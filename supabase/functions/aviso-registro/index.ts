// Aviso por correo cada vez que llega un registro nuevo.
// Lo dispara un Database Webhook de Supabase (INSERT en postulantes y
// solicitudes_ferreterias). Envía el correo con Resend.
//
// Variables (Supabase > Edge Functions > Secrets):
//   RESEND_API_KEY   clave de Resend
//   AVISO_PARA       correo que recibe los avisos
//   AVISO_DESDE      remitente verificado en Resend, ej. "Ferrepega <avisos@ferrepega.cl>"
//   WEBHOOK_SECRETO  texto largo al azar; el webhook lo manda en la cabecera x-webhook-secreto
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

  const envio = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("AVISO_DESDE"), to: [env("AVISO_PARA")], subject: asunto, html }),
  });
  if (!envio.ok) {
    console.error("Resend", envio.status, await envio.text());
    return new Response("Fallo el envío", { status: 502 });
  }
  return new Response("OK", { status: 200 });
});
