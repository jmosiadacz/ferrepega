// Asistente de postulación por WhatsApp (webhook).
// Recibe los mensajes del número de WhatsApp, guía la conversación (flujo.ts)
// y al final guarda la postulación en public.postulantes con origen "whatsapp",
// el audio en el bucket "audios" y el CV en "curriculums".
//
// NO está activo: aunque se despliegue, no responde nada mientras BOT_ACTIVO no sea "si".
//
// Funciona con dos proveedores que usan el mismo formato de mensajes:
//   PROVEEDOR=meta       WhatsApp Cloud API de Meta, directo (sin costo de plataforma).
//   PROVEEDOR=360dialog  360dialog, que permite usar el mismo número en la app y en el asistente.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   BOT_ACTIVO           "si" para que responda. Cualquier otro valor = apagado.
//   PROVEEDOR            "meta" o "360dialog"
//   WA_TOKEN             meta: token permanente de usuario del sistema. 360dialog: API key (D360-API-KEY).
//   WA_PHONE_NUMBER_ID   solo meta: id del número en WhatsApp Manager.
//   META_APP_SECRET      solo meta: secreto de la app, para validar la firma de cada aviso.
//   WA_VERIFY_TOKEN      texto al azar que se pega en Meta al registrar el webhook.
//   WEBHOOK_TOKEN        solo 360dialog: texto al azar que va en la URL del webhook (?t=...).
//   GRAPH_VERSION        opcional, por defecto v23.0
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase solo.

import {
  avanzar, filaPostulante, telefonoChileno,
  type Entrada, type Media, type Mensaje, type Sesion,
} from "./flujo.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const proveedor = () => (env("PROVEEDOR") === "360dialog" ? "360dialog" : "meta");
const graph = () => `https://graph.facebook.com/${env("GRAPH_VERSION") || "v23.0"}`;
const D360 = "https://waba-v2.360dialog.io";

// ---------- Supabase (REST con la clave de servicio) ----------
const sb = (ruta: string, init: RequestInit = {}) =>
  fetch(`${env("SUPABASE_URL")}${ruta}`, {
    ...init,
    headers: {
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });

async function yaProcesado(idMensaje: string): Promise<boolean> {
  // WhatsApp puede mandar el mismo aviso dos veces: cada id se atiende una sola vez.
  // Con ignore-duplicates, PostgREST devuelve [] si el id ya estaba.
  const r = await sb("/rest/v1/whatsapp_mensajes", {
    method: "POST",
    headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
    body: JSON.stringify({ id: idMensaje }),
  });
  if (!r.ok) throw new Error(`whatsapp_mensajes ${r.status} ${await r.text()}`);
  const filas = await r.json();
  return filas.length === 0;
}

async function leerSesion(tel: string): Promise<Sesion & { nombre_perfil?: string }> {
  const r = await sb(`/rest/v1/whatsapp_sesiones?telefono=eq.${encodeURIComponent(tel)}&select=paso,datos,nombre_perfil,actualizado`);
  const [f] = await r.json();
  if (!f) return { paso: "nuevo", datos: {} };
  // Una conversación abandonada hace más de 7 días parte de cero.
  if (Date.now() - new Date(f.actualizado).getTime() > 7 * 864e5 && f.paso !== "listo") {
    return { paso: "nuevo", datos: {} };
  }
  return { paso: f.paso, datos: f.datos ?? {}, nombre_perfil: f.nombre_perfil };
}

async function guardarSesion(tel: string, s: Sesion, nombrePerfil?: string) {
  await sb("/rest/v1/whatsapp_sesiones", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      telefono: tel, paso: s.paso, datos: s.datos,
      nombre_perfil: nombrePerfil ?? null, actualizado: new Date().toISOString(),
    }),
  });
}

async function subir(bucket: string, ruta: string, bytes: Uint8Array<ArrayBuffer>, mime: string) {
  const r = await sb(`/storage/v1/object/${bucket}/${ruta}`, {
    method: "POST",
    headers: { "Content-Type": mime, "x-upsert": "false" },
    body: bytes,
  });
  if (!r.ok) throw new Error(`Storage ${bucket} ${r.status} ${await r.text()}`);
}

async function borrarTodo(tel: string, waId: string) {
  // Postulaciones con ese teléfono (por WhatsApp o por la web) y sus archivos.
  const r = await sb(`/rest/v1/postulantes?telefono=eq.${encodeURIComponent(tel)}&select=id,cv_path,audio_path`);
  const filas: { cv_path: string | null; audio_path: string | null }[] = r.ok ? await r.json() : [];
  for (const [bucket, campo] of [["curriculums", "cv_path"], ["audios", "audio_path"]] as const) {
    const rutas = filas.map((f) => f[campo]).filter(Boolean);
    if (rutas.length) {
      await sb(`/storage/v1/object/${bucket}`, { method: "DELETE", body: JSON.stringify({ prefixes: rutas }) });
    }
  }
  await sb(`/rest/v1/postulantes?telefono=eq.${encodeURIComponent(tel)}`, { method: "DELETE" });
  await sb(`/rest/v1/whatsapp_sesiones?telefono=eq.${encodeURIComponent(waId)}`, { method: "DELETE" });
}

// Borra conversaciones a medias de más de 30 días y el registro de ids de más de 7.
async function limpiar() {
  const hace = (dias: number) => new Date(Date.now() - dias * 864e5).toISOString();
  await sb(`/rest/v1/whatsapp_sesiones?actualizado=lt.${hace(30)}&paso=neq.listo`, { method: "DELETE" });
  await sb(`/rest/v1/whatsapp_sesiones?actualizado=lt.${hace(365)}`, { method: "DELETE" });
  await sb(`/rest/v1/whatsapp_mensajes?recibido=lt.${hace(7)}`, { method: "DELETE" });
}

// ---------- WhatsApp ----------
function cuerpoMensaje(para: string, m: Mensaje) {
  const base = { messaging_product: "whatsapp", recipient_type: "individual", to: para };
  if (m.tipo === "texto") return { ...base, type: "text", text: { body: m.texto, preview_url: false } };
  if (m.tipo === "botones") {
    return {
      ...base, type: "interactive",
      interactive: {
        type: "button", body: { text: m.texto },
        action: { buttons: m.botones.map((b) => ({ type: "reply", reply: { id: b.id, title: b.titulo } })) },
      },
    };
  }
  return {
    ...base, type: "interactive",
    interactive: {
      type: "list", body: { text: m.texto },
      action: { button: m.boton, sections: [{ title: "Cargos", rows: m.filas.map((f) => ({ id: f.id, title: f.titulo })) }] },
    },
  };
}

async function enviar(para: string, m: Mensaje) {
  const [url, headers] = proveedor() === "360dialog"
    ? [`${D360}/messages`, { "D360-API-KEY": env("WA_TOKEN") }]
    : [`${graph()}/${env("WA_PHONE_NUMBER_ID")}/messages`, { Authorization: `Bearer ${env("WA_TOKEN")}` }];
  const r = await fetch(url, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpoMensaje(para, m)),
  });
  if (!r.ok) console.error("Envío WhatsApp", r.status, await r.text());
}

async function bajarMedia(id: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; mime: string }> {
  const m360 = proveedor() === "360dialog";
  const auth: Record<string, string> = m360
    ? { "D360-API-KEY": env("WA_TOKEN") }
    : { Authorization: `Bearer ${env("WA_TOKEN")}` };
  const info = await fetch(m360 ? `${D360}/${id}` : `${graph()}/${id}`, { headers: auth });
  if (!info.ok) throw new Error(`Media ${id} ${info.status}`);
  const { url, mime_type } = await info.json();
  // 360dialog pide bajar el archivo por su propio dominio.
  const destino = m360 ? String(url).replace("https://lookaside.fbsbx.com", D360) : url;
  const r = await fetch(destino, { headers: auth });
  if (!r.ok) throw new Error(`Descarga ${id} ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("Archivo de más de 5 MB");
  return { bytes, mime: String(mime_type || "").split(";")[0].trim() };
}

const EXT_AUDIO: Record<string, string> = {
  "audio/ogg": "ogg", "audio/opus": "ogg", "audio/mpeg": "mp3", "audio/mp4": "m4a",
  "audio/aac": "aac", "audio/webm": "webm", "audio/wav": "wav",
};
const EXT_CV: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

function rutaNueva(ext: string) {
  const f = new Date();
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.${ext}`;
}

async function guardarArchivo(media: Media | undefined, bucket: string, tabla: Record<string, string>) {
  if (!media) return null;
  try {
    const { bytes, mime } = await bajarMedia(media.id);
    const ext = tabla[mime] ?? tabla[media.mime.split(";")[0].trim()];
    if (!ext) return null;
    const ruta = rutaNueva(ext);
    // El bucket de audios no acepta audio/opus como tipo: se sube como audio/ogg.
    await subir(bucket, ruta, bytes, mime === "audio/opus" ? "audio/ogg" : mime);
    return ruta;
  } catch (e) {
    console.error("Archivo", bucket, e);
    return null;
  }
}

async function guardarPostulacion(waId: string, s: Sesion, nombrePerfil?: string) {
  const tel = telefonoChileno(waId);
  if (!tel) return false;
  const [audioPath, cvPath] = await Promise.all([
    guardarArchivo(s.datos.audio, "audios", EXT_AUDIO),
    guardarArchivo(s.datos.cv, "curriculums", EXT_CV),
  ]);
  const fila = filaPostulante(s.datos, { telefono: tel, nombrePerfil, audioPath, cvPath });
  const r = await sb("/rest/v1/postulantes", {
    method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify(fila),
  });
  if (!r.ok) {
    console.error("Insert postulante", r.status, await r.text());
    return false;
  }
  return true;
}

// Traduce el mensaje de WhatsApp a una entrada del flujo.
function entradaDe(msg: any): Entrada {
  switch (msg.type) {
    case "text": return { tipo: "texto", texto: String(msg.text?.body ?? "") };
    case "button": return { tipo: "respuesta", id: String(msg.button?.payload ?? ""), texto: String(msg.button?.text ?? "") };
    case "interactive": {
      const r = msg.interactive?.button_reply ?? msg.interactive?.list_reply ?? {};
      return { tipo: "respuesta", id: String(r.id ?? ""), texto: String(r.title ?? "") };
    }
    case "audio": return { tipo: "audio", media: { id: msg.audio.id, mime: String(msg.audio.mime_type ?? "") } };
    case "document":
      return { tipo: "documento", media: { id: msg.document.id, mime: String(msg.document.mime_type ?? ""), nombre: msg.document.filename } };
    case "image": return { tipo: "imagen", media: { id: msg.image.id, mime: String(msg.image.mime_type ?? "") } };
    default: return { tipo: "otro" };
  }
}

async function firmaValida(req: Request, cuerpo: string): Promise<boolean> {
  if (proveedor() === "360dialog") {
    return !!env("WEBHOOK_TOKEN") && new URL(req.url).searchParams.get("t") === env("WEBHOOK_TOKEN");
  }
  const firma = req.headers.get("x-hub-signature-256") ?? "";
  if (!env("META_APP_SECRET") || !firma.startsWith("sha256=")) return false;
  const clave = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(env("META_APP_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(cuerpo)));
  const esperado = "sha256=" + [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (esperado.length !== firma.length) return false;
  let dif = 0;
  for (let i = 0; i < firma.length; i++) dif |= esperado.charCodeAt(i) ^ firma.charCodeAt(i);
  return dif === 0;
}

async function atender(msg: any, contactos: any[]) {
  const waId = String(msg.from ?? "");
  if (!waId || !msg.id) return;
  if (await yaProcesado(msg.id)) return;

  const nombrePerfil = contactos.find((c) => c.wa_id === waId)?.profile?.name;
  const sesion = await leerSesion(waId);

  if (!telefonoChileno(waId)) {
    await enviar(waId, { tipo: "texto", texto: "Por ahora Ferrepega solo recibe postulaciones de números de Chile (+56)." });
    return;
  }

  const res = avanzar({ paso: sesion.paso, datos: sesion.datos }, entradaDe(msg));

  if (res.accion === "borrar") {
    await borrarTodo(telefonoChileno(waId)!, waId);
  } else {
    await guardarSesion(waId, res.sesion, nombrePerfil ?? sesion.nombre_perfil);
  }
  if (res.accion === "guardar") {
    const ok = await guardarPostulacion(waId, res.sesion, nombrePerfil ?? sesion.nombre_perfil);
    if (!ok) {
      await enviar(waId, { tipo: "texto", texto: "Tuvimos un problema al guardar tu postulación. Te escribimos nosotros en un rato." });
      return;
    }
  }
  for (const m of res.mensajes) await enviar(waId, m);
}

Deno.serve(async (req) => {
  // Verificación del webhook (solo Meta, al registrarlo).
  if (req.method === "GET") {
    const u = new URL(req.url);
    if (u.searchParams.get("hub.mode") === "subscribe" && env("WA_VERIFY_TOKEN") &&
        u.searchParams.get("hub.verify_token") === env("WA_VERIFY_TOKEN")) {
      return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
    }
    return new Response("No autorizado", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });

  const cuerpo = await req.text();
  if (!(await firmaValida(req, cuerpo))) return new Response("No autorizado", { status: 401 });
  if (env("BOT_ACTIVO") !== "si") return new Response("Apagado", { status: 200 });

  let datos: any;
  try { datos = JSON.parse(cuerpo); } catch { return new Response("JSON inválido", { status: 400 }); }

  for (const entry of datos.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value ?? {};
      // Mensajes que la persona escribe. Los "statuses" (entregado, leído) y los ecos de la app se ignoran.
      for (const msg of v.messages ?? []) {
        try { await atender(msg, v.contacts ?? []); } catch (e) { console.error("Atender", e); }
      }
    }
  }
  if (Math.random() < 0.02) limpiar().catch((e) => console.error("Limpiar", e));
  return new Response("OK", { status: 200 });
});
