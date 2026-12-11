// Envía por correo la ficha completa de un postulante (datos, CV y audio adjuntos)
// a la dirección que escriba un administrador en el panel. Pedido de JOSE, 11 dic 2026.
//
// Solo responde a sesiones del panel cuyo correo esté en public.administradores
// (se comprueba con la función es_admin usando el token de quien llama).
// Usa los mismos secrets que aviso-registro: RESEND_API_KEY, RESPUESTA_DESDE,
// RESPONDER_A. SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY los pone Supabase.

const env = (k: string) => Deno.env.get(k) ?? "";
const ORIGENES = ["https://ferrepega.cl", "https://www.ferrepega.cl", "https://ferrepega.pages.dev"];
const MAX_ADJUNTOS = 20 * 1024 * 1024;

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGENES.includes(o) ? o : ORIGENES[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
const responder = (req: Request, estado: number, datos: unknown) =>
  new Response(JSON.stringify(datos), { status: estado, headers: { ...cors(req), "Content-Type": "application/json" } });

const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );
const correoValido = (c: string) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(c) && c.length <= 160;
const pesos = (n: unknown) => "$" + Number(n).toLocaleString("es-CL");
function telVisible(t: unknown) {
  const n = String(t ?? "").replace(/^\+56/, "");
  return n.length === 9 ? `+56 ${n[0]} ${n.slice(1, 5)} ${n.slice(5)}` : String(t ?? "");
}
function limpio(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]+/g, "").trim();
}

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function bajar(bucket: string, ruta: string): Promise<Uint8Array | null> {
  const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/${bucket}/${ruta}`, {
    headers: { Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`, apikey: env("SUPABASE_SERVICE_ROLE_KEY") },
  });
  if (!r.ok) { console.error("Storage", bucket, r.status); return null; }
  return new Uint8Array(await r.arrayBuffer());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return responder(req, 405, { error: "Método no permitido" });

  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return responder(req, 401, { error: "Falta la sesión" });

  // ¿Quien llama es administrador?
  const adm = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/es_admin`, {
    method: "POST",
    headers: { Authorization: auth, apikey: env("SUPABASE_ANON_KEY"), "Content-Type": "application/json" },
    body: "{}",
  });
  if (!adm.ok || (await adm.json()) !== true) return responder(req, 403, { error: "Sin permiso" });

  let datos: { postulante_id?: string; para?: string; incluir_contacto?: boolean; nota?: string };
  try { datos = await req.json(); } catch { return responder(req, 400, { error: "Datos inválidos" }); }
  const para = String(datos.para ?? "").trim().toLowerCase();
  if (!correoValido(para)) return responder(req, 400, { error: "Correo de destino inválido" });
  if (!/^[0-9a-f-]{36}$/.test(String(datos.postulante_id ?? ""))) return responder(req, 400, { error: "Postulante inválido" });
  const nota = String(datos.nota ?? "").trim().slice(0, 1000);

  const rp = await fetch(
    `${env("SUPABASE_URL")}/rest/v1/postulantes?id=eq.${datos.postulante_id}&select=*`,
    { headers: { Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`, apikey: env("SUPABASE_SERVICE_ROLE_KEY") } },
  );
  const p = rp.ok ? (await rp.json())[0] : null;
  if (!p) return responder(req, 404, { error: "No se encontró el postulante" });

  const filas: [string, unknown][] = [
    ["Nombre", p.nombre],
    ["Cargo", p.cargo],
    ["Comuna", p.comuna],
    ["Experiencia", p.anos_experiencia == null ? null : `${p.anos_experiencia} ${p.anos_experiencia === 1 ? "año" : "años"}`],
    ["Último trabajo", p.ultimo_trabajo],
    ["Disponibilidad", p.disponibilidad],
    ["Sueldo líquido esperado", p.sueldo_esperado ? pesos(p.sueldo_esperado) : null],
    ["Productos que conoce", p.productos],
    ["Licencia", p.licencia_clase ? `${p.licencia_clase} (${p.licencia_vigente ? "vigente" : "no vigente"})` : null],
  ];
  if (datos.incluir_contacto) filas.push(["Teléfono", telVisible(p.telefono)], ["Correo", p.correo]);
  const visibles = filas.filter(([, v]) => v != null && v !== "");

  const adjuntos: { filename: string; content: string }[] = [];
  let peso = 0;
  const base = limpio(p.nombre) || "postulante";
  for (const [bucket, ruta, prefijo] of [["curriculums", p.cv_path, "CV"], ["audios", p.audio_path, "Audio"]] as const) {
    if (!ruta) continue;
    const b = await bajar(bucket, ruta);
    if (!b) continue;
    peso += b.length;
    if (peso > MAX_ADJUNTOS) break;
    adjuntos.push({ filename: `${prefijo} ${base}.${ruta.split(".").pop()}`, content: base64(b) });
  }

  const asunto = `Postulante ${p.cargo}: ${p.nombre}`;
  const lista = adjuntos.length ? "Adjuntamos " + adjuntos.map((a) => a.filename.startsWith("CV") ? "su currículum" : "su audio de presentación").join(" y ") + "." : "";
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1a16;max-width:600px">
    <p style="margin:0 0 14px">Hola:</p>
    <p style="margin:0 0 14px">Te compartimos los antecedentes de <b>${esc(p.nombre)}</b>, postulante a ${esc(p.cargo)} en Ferrepega. ${esc(lista)}</p>
    ${nota ? `<p style="margin:0 0 14px;padding:10px 12px;background:#f4efe4;border-radius:8px">${esc(nota).replace(/\n/g, "<br>")}</p>` : ""}
    <table style="border-collapse:collapse;margin:0 0 14px">${visibles.map(([k, v]) =>
      `<tr><td style="padding:5px 14px 5px 0;color:#5d574d;vertical-align:top">${esc(k)}</td><td style="padding:5px 0"><b>${esc(v)}</b></td></tr>`).join("")}</table>
    <p style="margin:20px 0 0;color:#5d574d">Equipo Ferrepega · <a href="https://ferrepega.cl" style="color:#1c1a16">ferrepega.cl</a></p>
  </div>`;
  const texto = [
    "Hola:", `Te compartimos los antecedentes de ${p.nombre}, postulante a ${p.cargo} en Ferrepega. ${lista}`,
    ...(nota ? [nota] : []), visibles.map(([k, v]) => `${k}: ${v}`).join("\n"), "Equipo Ferrepega · ferrepega.cl",
  ].join("\n\n");

  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("RESPUESTA_DESDE") || "Ferrepega <contacto@ferrepega.cl>",
      to: [para],
      reply_to: env("RESPONDER_A") || undefined,
      subject: asunto, html, text: texto, attachments: adjuntos,
    }),
  });
  if (!envio.ok) {
    console.error("Resend", envio.status, await envio.text());
    return responder(req, 502, { error: "No se pudo enviar el correo" });
  }
  return responder(req, 200, { ok: true, adjuntos: adjuntos.map((a) => a.filename) });
});
