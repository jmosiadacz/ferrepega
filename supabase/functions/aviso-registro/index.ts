// Aviso por correo cada vez que llega un registro nuevo.
// Lo dispara un Database Webhook de Supabase (INSERT en postulantes y
// solicitudes_ferreterias). Envía el correo con Resend.
// Además manda una respuesta automática de agradecimiento a quien se inscribió,
// si dejó correo: un texto para postulantes y otro para ferreterías.
//
// Variables (Supabase > Edge Functions > Secrets):
//   RESEND_API_KEY   clave de Resend
//   AVISO_PARA       correo que recibe los avisos
//   AVISO_DESDE      remitente verificado en Resend, ej. "Ferrepega <avisos@ferrepega.cl>"
//   WEBHOOK_SECRETO  texto largo al azar; el webhook lo manda en la cabecera x-webhook-secreto
//   RESPONDER_A      (opcional) correo que recibe las respuestas a la confirmación; si falta, usa AVISO_PARA
//   WHATSAPP         (opcional) número de Ferrepega para el pie de la confirmación, ej. 56955284862
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase solo.

const env = (k: string) => Deno.env.get(k) ?? "";

const esc = (v: unknown) =>
  String(v ?? "—").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );

const fila = (k: string, v: unknown) =>
  `<tr><td style="padding:6px 12px 6px 0;color:#5d574d;vertical-align:top">${esc(k)}</td><td style="padding:6px 0"><b>${esc(v)}</b></td></tr>`;

async function enlaceCv(ruta: string): Promise<string | null> {
  const r = await fetch(`${env("SUPABASE_URL")}/storage/v1/object/sign/curriculums/${ruta}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ expiresIn: 60 * 60 * 24 * 7 }), // 7 días
  });
  if (!r.ok) return null;
  const { signedURL } = await r.json();
  return `${env("SUPABASE_URL")}/storage/v1${signedURL}`;
}

function waLink(tel: string) {
  return `https://wa.me/${tel.replace(/\D/g, "")}`;
}

const nombrePila = (n: unknown) => String(n ?? "").trim().split(/\s+/)[0] || "";

function telVisible(tel: string) {
  const d = tel.replace(/\D/g, "");
  return d.length === 11 ? `+${d.slice(0, 2)} ${d.slice(2, 3)} ${d.slice(3, 7)} ${d.slice(7)}` : tel;
}

async function enviar(para: string, asunto: string, html: string, responderA?: string) {
  const body: Record<string, unknown> = { from: env("AVISO_DESDE"), to: [para], subject: asunto, html };
  if (responderA) body.reply_to = responderA;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) console.error("Resend", para, r.status, await r.text());
  return r.ok;
}

// Respuesta automática a quien se inscribió.
function confirmacion(table: string, r: Record<string, unknown>): { asunto: string; html: string } | null {
  const hola = nombrePila(table === "postulantes" ? r.nombre : r.contacto);
  const wa = (env("WHATSAPP") || "56955284862").replace(/\D/g, "");
  const pieWa = wa
    ? `<p style="color:#5d574d;font-size:13px">Si necesitas algo, respóndenos este correo o escríbenos al WhatsApp <a href="https://wa.me/${wa}">${esc(telVisible(wa))}</a>.</p>`
    : `<p style="color:#5d574d;font-size:13px">Si necesitas algo, responde este correo.</p>`;
  let asunto: string;
  let cuerpo: string;

  if (table === "postulantes") {
    asunto = "Gracias por inscribirte en Ferrepega";
    cuerpo = `
      <p>Hola${hola ? " " + esc(hola) : ""}:</p>
      <p>Gracias por inscribirte en Ferrepega y por la confianza. Recibimos tu postulación como <b>${esc(r.cargo)}</b>.</p>
      <p>Desde ya empezamos a trabajar en tu solicitud. Cuando una ferretería busque a alguien como tú, te escribimos por WhatsApp al número que dejaste.</p>
      <p>Si quieres corregir o borrar tus datos, escríbenos la palabra BORRAR.</p>`;
  } else if (table === "solicitudes_ferreterias") {
    asunto = `Recibimos tu solicitud de ${String(r.cargo ?? "personal")}`;
    cuerpo = `
      <p>Hola${hola ? " " + esc(hola) : ""}:</p>
      <p>Gracias por confiar en Ferrepega para buscar personal para <b>${esc(r.ferreteria)}</b>. Recibimos tu solicitud de <b>${esc(r.cargo)}</b> en ${esc(r.comuna)}.</p>
      <p>Desde ya empezamos a trabajar en ella: revisamos nuestra base de postulantes del rubro y te llamamos al ${esc(telVisible(String(r.telefono ?? "")))} para conocer bien el cargo.</p>`;
  } else {
    return null;
  }

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1a16;max-width:560px">
    ${cuerpo}
    <p>Saludos,<br><b>Equipo Ferrepega</b><br><span style="color:#5d574d">La bolsa de empleo de las ferreterías · ferrepega.cl</span></p>
    ${pieWa}
  </div>`;
  return { asunto, html };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  if (!env("WEBHOOK_SECRETO") || req.headers.get("x-webhook-secreto") !== env("WEBHOOK_SECRETO")) {
    return new Response("No autorizado", { status: 401 });
  }

  const { type, table, record: r } = await req.json();
  if (type !== "INSERT" || !r) return new Response("Ignorado", { status: 200 });

  let asunto: string;
  let cuerpo: string;

  if (table === "postulantes") {
    const cv = r.cv_path ? await enlaceCv(r.cv_path) : null;
    asunto = `Nuevo postulante: ${r.nombre} (${r.cargo}${r.comuna ? ", " + r.comuna : ""})`;
    cuerpo = [
      fila("Nombre", r.nombre),
      fila("Teléfono", r.telefono),
      r.comuna ? fila("Comuna", r.comuna) : "",
      fila("Cargo", r.cargo),
      r.anos_experiencia != null ? fila("Años de experiencia", r.anos_experiencia) : "",
      r.ultimo_trabajo ? fila("Último trabajo", r.ultimo_trabajo) : "",
      r.licencia_clase ? fila("Licencia", `${r.licencia_clase} (${r.licencia_vigente ? "vigente" : "no vigente"})`) : "",
      r.productos ? fila("Productos que conoce", r.productos) : "",
      r.disponibilidad ? fila("Disponibilidad", r.disponibilidad) : "",
      r.sueldo_esperado ? fila("Sueldo líquido esperado", `$${Number(r.sueldo_esperado).toLocaleString("es-CL")}`) : "",
      fila("Origen", r.origen),
    ].join("");
    if (cv) cuerpo += `<p><a href="${esc(cv)}">Descargar currículum</a> (enlace válido 7 días)</p>`;
  } else if (table === "solicitudes_ferreterias") {
    asunto = `Ferretería busca ${r.cargo}: ${r.ferreteria} (${r.comuna})`;
    cuerpo = [
      fila("Ferretería", r.ferreteria),
      fila("Contacto", r.contacto),
      fila("Teléfono", r.telefono),
      r.correo ? fila("Correo", r.correo) : "",
      fila("Comuna", r.comuna),
      fila("Cargo", r.cargo),
      fila("Detalles", r.detalles),
    ].join("");
  } else {
    return new Response("Tabla no reconocida", { status: 200 });
  }

  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#1c1a16">
    <h2 style="margin:0 0 12px">${esc(asunto)}</h2>
    <table style="border-collapse:collapse">${cuerpo}</table>
    <p><a href="${esc(waLink(r.telefono))}">Abrir chat de WhatsApp</a></p>
  </div>`;

  const avisoOk = await enviar(env("AVISO_PARA"), asunto, html);

  // Confirmación al inscrito. Si falla, queda en el registro de la función
  // y no se reintenta, para no duplicar el aviso interno.
  if (r.correo) {
    const c = confirmacion(table, r);
    if (c) await enviar(String(r.correo), c.asunto, c.html, env("RESPONDER_A") || env("AVISO_PARA"));
  }

  if (!avisoOk) return new Response("Fallo el envío", { status: 502 });
  return new Response("OK", { status: 200 });
});
