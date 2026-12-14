// Correo automático a postulantes con ficha incompleta que dejaron correo (pedido de JOSE, 14 dic 2026).
// Por WhatsApp no se manda nada automático: Meta cobra la plantilla. El WhatsApp lo manda JOSE desde el panel.
//
// Cada vez que corre (pg_cron, ver supabase/manual/programar_aviso_fichas.sql):
//   1. busca postulantes con correo, que no estén descartados, sin aviso_ficha_enviado,
//      inscritos hace más de ESPERA_MINUTOS (para no escribirle a quien sigue llenando el formulario);
//   2. a los que les falta algún dato les manda UNA vez un correo con su enlace personal
//      https://ferrepega.cl/completar/#<token_ficha> (por Resend, como los avisos que ya manda el sitio);
//   3. marca aviso_ficha_enviado en todas sus postulaciones (mismo teléfono) para no repetir.
// Apagado mientras ACTIVO no sea "si".
//
// Secrets (Supabase > Edge Functions > Secrets):
//   ACTIVO           "si" para que envíe. Cualquier otro valor = solo cuenta, no envía.
//   RESEND_API_KEY   la misma de aviso-registro.
//   AVISO_DESDE      remitente verificado, ej. "Ferrepega <avisos@ferrepega.cl>" (ya existe).
//   RESPUESTA_A      opcional: correo que recibe las respuestas (reply-to), ej. contacto@ferrepega.cl
//   ESPERA_MINUTOS   opcional, por defecto 30.
//   MAX_POR_VUELTA   opcional, por defecto 20.
//   SITIO            opcional, por defecto https://ferrepega.cl
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase solo.

const env = (k: string) => Deno.env.get(k) ?? "";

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

type Fila = { id: string; nombre: string; telefono: string; correo: string; token_ficha: string };

// "sebastián eugenio castillo rojas" -> "Sebastián"
export function primerNombre(nombre: string) {
  const n = (nombre || "").trim().split(/\s+/)[0] ?? "";
  return n ? n.charAt(0).toLocaleUpperCase("es-CL") + n.slice(1).toLocaleLowerCase("es-CL") : "";
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function correo(nombre: string, enlace: string) {
  const hola = nombre ? `Hola ${nombre}` : "Hola";
  const texto =
    `${hola}, gracias por inscribirte en Ferrepega.\n\n` +
    `Tu ficha está incompleta y, si la completas, podemos encontrarte mejores ferreterías que calcen contigo. ` +
    `Toma dos minutos:\n${enlace}\n\n` +
    `Si ya no buscas trabajo, escríbenos BORRAR a nuestro WhatsApp y eliminamos tus datos.\n\nFerrepega`;
  const html =
    `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#141210;max-width:560px">` +
    `<p>${esc(hola)}, gracias por inscribirte en Ferrepega.</p>` +
    `<p>Tu ficha está incompleta y, si la completas, podemos encontrarte mejores ferreterías que calcen contigo. Toma dos minutos.</p>` +
    `<p><a href="${esc(enlace)}" style="display:inline-block;background:#ffc61a;color:#141210;font-weight:bold;` +
    `padding:12px 20px;border:2px solid #141210;border-radius:8px;text-decoration:none">Completar mi ficha</a></p>` +
    `<p style="font-size:13px;color:#5a534a">Si el botón no funciona, copia este enlace: ${esc(enlace)}</p>` +
    `<p style="font-size:13px;color:#5a534a">Si ya no buscas trabajo, escríbenos BORRAR a nuestro WhatsApp y eliminamos tus datos.</p>` +
    `<p>Ferrepega</p></div>`;
  return { asunto: "Tu ficha en Ferrepega está incompleta", texto, html };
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
  const c = correo(primerNombre(f.nombre), enlace);
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env("AVISO_DESDE"), to: [f.correo], subject: c.asunto, text: c.texto, html: c.html,
      ...(env("RESPUESTA_A") ? { reply_to: env("RESPUESTA_A") } : {}),
    }),
  });
  const cuerpo = await r.text();
  return { ok: r.ok, detalle: r.ok ? `correo enviado ${cuerpo.match(/"id":"([^"]+)"/)?.[1] ?? ""}` : `error ${r.status} ${cuerpo}` };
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
    `/rest/v1/postulantes?estado=neq.descartado&correo=not.is.null&aviso_ficha_enviado=is.null` +
      `&creado=lt.${antes}&select=id,nombre,telefono,correo,token_ficha&order=creado.asc&limit=200`,
  );
  if (!r.ok) return Response.json({ error: await r.text() }, { status: 500 });
  const filas: Fila[] = await r.json();

  // Un correo por teléfono (quien postuló a dos cargos recibe uno solo).
  const porTelefono = new Map<string, Fila>();
  for (const f of filas) if (f.correo?.includes("@") && !porTelefono.has(f.telefono)) porTelefono.set(f.telefono, f);
  const pendientes: Fila[] = [];
  for (const f of porTelefono.values()) if ((await falta(f.token_ficha)).length) pendientes.push(f);

  const informe: Record<string, unknown> = { candidatos: pendientes.length, enviados: 0, errores: 0 };
  if (env("ACTIVO") !== "si" || !env("RESEND_API_KEY") || !env("AVISO_DESDE")) {
    return Response.json({ ...informe, apagado: true });
  }
  for (const f of pendientes.slice(0, max)) {
    if (!(await reservar(f.telefono))) continue;
    const res = await enviar(f);
    await resultado(f.telefono, res.detalle);
    informe[res.ok ? "enviados" : "errores"] = (informe[res.ok ? "enviados" : "errores"] as number) + 1;
  }
  return Response.json(informe);
});
