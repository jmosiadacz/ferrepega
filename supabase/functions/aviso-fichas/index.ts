// Aviso automático a postulantes con ficha incompleta (pedido de JOSE, 13 dic 2026).
//
// Cada vez que corre (pg_cron, ver supabase/manual/programar_aviso_fichas.sql):
//   1. revisa que la plantilla de Meta esté APROBADA; si no, no hace nada;
//   2. busca postulantes en estado "nuevo", sin ficha_completada y sin aviso_ficha_enviado,
//      inscritos hace más de ESPERA_MINUTOS (para no escribirle a quien sigue llenando el formulario);
//   3. a los que les falta algún dato les manda UNA vez la plantilla completar_ficha_postulante
//      con su nombre y su enlace personal https://ferrepega.cl/completar/#<token_ficha>;
//   4. marca aviso_ficha_enviado en todas sus postulaciones (mismo teléfono) para no repetir.
// Solo envía entre 9:00 y 21:00 de Chile. Apagado mientras ACTIVO no sea "si".
//
// Secrets (Supabase > Edge Functions > Secrets):
//   ACTIVO                 "si" para que envíe. Cualquier otro valor = solo cuenta, no envía.
//   KAPSO_API_KEY          clave de la API de Kapso.
//   KAPSO_PHONE_NUMBER_ID  1450465174819859 (número de Ferrepega en Kapso).
//   KAPSO_WABA_ID          3499476256890170 (para revisar la plantilla).
//   PLANTILLA              opcional, por defecto completar_ficha_postulante (idioma es).
//   ESPERA_MINUTOS         opcional, por defecto 30.
//   MAX_POR_VUELTA         opcional, por defecto 20.
//   SITIO                  opcional, por defecto https://ferrepega.cl
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase solo.

const env = (k: string) => Deno.env.get(k) ?? "";
const API = "https://api.kapso.ai/meta/whatsapp/v24.0";
const plantilla = () => env("PLANTILLA") || "completar_ficha_postulante";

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

const kapso = (ruta: string, init: RequestInit = {}) =>
  fetch(`${API}${ruta}`, {
    ...init,
    headers: { "X-API-Key": env("KAPSO_API_KEY"), "Content-Type": "application/json", ...(init.headers ?? {}) },
  });

type Fila = { id: string; nombre: string; telefono: string; token_ficha: string };

// "sebastián eugenio castillo rojas" -> "Sebastián"
export function primerNombre(nombre: string) {
  const n = (nombre || "").trim().split(/\s+/)[0] ?? "";
  return n ? n.charAt(0).toLocaleUpperCase("es-CL") + n.slice(1).toLocaleLowerCase("es-CL") : "";
}

function horaChile() {
  return Number(new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "numeric", hour12: false }).format(new Date()));
}

async function plantillaAprobada(): Promise<boolean> {
  const r = await kapso(`/${env("KAPSO_WABA_ID")}/message_templates?name=${encodeURIComponent(plantilla())}`);
  if (!r.ok) return false;
  const j = await r.json();
  return (j.data ?? []).some((t: any) => t.name === plantilla() && t.language === "es" && t.status === "APPROVED");
}

async function falta(token: string): Promise<string[]> {
  const r = await sb("/rest/v1/rpc/ficha_pendiente", { method: "POST", body: JSON.stringify({ p_token: token }) });
  if (!r.ok) return [];
  return (await r.json())?.falta ?? [];
}

// Marca todas las postulaciones del teléfono. Devuelve false si otra vuelta ya lo había marcado.
async function reservar(tel: string): Promise<boolean> {
  const r = await sb(
    `/rest/v1/postulantes?telefono=eq.${encodeURIComponent(tel)}&aviso_ficha_enviado=is.null&select=id`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ aviso_ficha_enviado: new Date().toISOString(), aviso_ficha_resultado: "enviando" }),
    },
  );
  return r.ok && (await r.json()).length > 0;
}

async function resultado(tel: string, texto: string) {
  await sb(`/rest/v1/postulantes?telefono=eq.${encodeURIComponent(tel)}`, {
    method: "PATCH", headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ aviso_ficha_resultado: texto.slice(0, 300) }),
  });
}

async function enviar(f: Fila) {
  const enlace = `${env("SITIO") || "https://ferrepega.cl"}/completar/#${f.token_ficha}`;
  const r = await kapso(`/${env("KAPSO_PHONE_NUMBER_ID")}/messages`, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: f.telefono.replace(/^\+/, ""),
      type: "template",
      template: {
        name: plantilla(),
        language: { code: "es" },
        components: [{
          type: "body",
          parameters: [{ type: "text", text: primerNombre(f.nombre) || "hola" }, { type: "text", text: enlace }],
        }],
      },
    }),
  });
  const cuerpo = await r.text();
  return { ok: r.ok, detalle: r.ok ? `enviado ${cuerpo.match(/wamid[^"]*/)?.[0] ?? ""}` : `error ${r.status} ${cuerpo}` };
}

Deno.serve(async (req) => {
  // Solo la llama pg_cron con la clave de servicio.
  if (req.headers.get("authorization") !== `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`) {
    return new Response("No autorizado", { status: 401 });
  }

  const espera = Number(env("ESPERA_MINUTOS") || 30);
  const max = Number(env("MAX_POR_VUELTA") || 20);
  const antes = new Date(Date.now() - espera * 60_000).toISOString();
  const r = await sb(
    `/rest/v1/postulantes?estado=eq.nuevo&ficha_completada=is.null&aviso_ficha_enviado=is.null` +
      `&creado=lt.${antes}&select=id,nombre,telefono,token_ficha&order=creado.asc&limit=200`,
  );
  if (!r.ok) return Response.json({ error: await r.text() }, { status: 500 });
  const filas: Fila[] = await r.json();

  // Una vez por teléfono (quien postuló a dos cargos recibe un solo mensaje).
  const porTelefono = new Map<string, Fila>();
  for (const f of filas) if (!porTelefono.has(f.telefono)) porTelefono.set(f.telefono, f);
  const pendientes: Fila[] = [];
  for (const f of porTelefono.values()) if ((await falta(f.token_ficha)).length) pendientes.push(f);

  const informe: Record<string, unknown> = { candidatos: pendientes.length, enviados: 0, errores: 0 };
  if (env("ACTIVO") !== "si") return Response.json({ ...informe, apagado: true });
  const h = horaChile();
  if (h < 9 || h >= 21) return Response.json({ ...informe, fuera_de_horario: true });
  if (!(await plantillaAprobada())) return Response.json({ ...informe, plantilla_no_aprobada: true });

  for (const f of pendientes.slice(0, max)) {
    if (!(await reservar(f.telefono))) continue;
    const res = await enviar(f);
    await resultado(f.telefono, res.detalle);
    informe[res.ok ? "enviados" : "errores"] = (informe[res.ok ? "enviados" : "errores"] as number) + 1;
  }
  return Response.json(informe);
});
