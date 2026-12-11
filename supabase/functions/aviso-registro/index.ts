// Aviso por correo cada vez que llega un registro nuevo.
// Lo dispara un Database Webhook de Supabase (INSERT en postulantes y
// solicitudes_ferreterias). Envía el correo con Resend.
//
// Variables (Supabase > Edge Functions > Secrets):
//   RESEND_API_KEY   clave de Resend
//   AVISO_PARA       correo que recibe los avisos
//   AVISO_DESDE      remitente verificado en Resend, ej. "Ferrepega <avisos@ferrepega.cl>"
//   WEBHOOK_SECRETO  texto largo al azar; el webhook lo manda en la cabecera x-webhook-secreto
//   RESPUESTA_DESDE  remitente de la respuesta al inscrito, ej. "Ferrepega <contacto@ferrepega.cl>"
//   RESPONDER_A      correo que recibe las respuestas del inscrito, ej. contacto@ferrepega.cl
//   WHATSAPP_VISIBLE número que se muestra en la respuesta, ej. "+56 9 5528 4862"
//
// Además del aviso interno, si el registro trae correo se le envía al inscrito
// una respuesta automática de agradecimiento (pedido de JOSE, 10 dic 2026).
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

async function enviar(correo: Record<string, unknown>): Promise<boolean> {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify(correo),
  });
  if (!r.ok) console.error("Resend", r.status, await r.text());
  return r.ok;
}

const primerNombre = (n: unknown) => String(n ?? "").trim().split(/\s+/)[0] || "";

function telVisible(t: unknown) {
  const n = String(t ?? "").replace(/^\+56/, "");
  return n.length === 9 ? `+56 ${n[0]} ${n.slice(1, 5)} ${n.slice(5)}` : String(t ?? "");
}

// Respuesta automática al inscrito. Textos aprobados por JOSE el 10 dic 2026.
function respuesta(table: string, r: Record<string, unknown>) {
  const correo = String(r.correo ?? "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(correo)) return null;
  const wa = env("WHATSAPP_VISIBLE") || "+56 9 5528 4862";
  let asunto: string, parrafos: string[];
  if (table === "postulantes") {
    const nombre = primerNombre(r.nombre);
    asunto = `Gracias por postular, ${nombre}`;
    parrafos = [
      `Hola ${nombre}:`,
      `Gracias por la confianza al inscribirte en Ferrepega para el cargo de ${r.cargo}. Nuestro equipo ya está trabajando en tu postulación.`,
      `Cuando aparezca una ferretería que calce con tu perfil, te escribimos por WhatsApp al ${telVisible(r.telefono)}. Guarda nuestro número, ${wa}, para que reconozcas el mensaje.`,
    ];
  } else if (table === "solicitudes_ferreterias") {
    const nombre = primerNombre(r.contacto);
    asunto = `Recibimos tu búsqueda de ${r.cargo}`;
    parrafos = [
      `Hola ${nombre}:`,
      `Gracias por la confianza al inscribir a ${r.ferreteria} en Ferrepega. Nuestro equipo ya está trabajando en tu solicitud de ${r.cargo} en ${r.comuna}.`,
      `Te vamos a contactar por WhatsApp al ${telVisible(r.telefono)} para afinar el perfil y después enviarte candidatos revisados.`,
    ];
  } else return null;
  const firma = "Equipo Ferrepega · ferrepega.cl";
  const html = `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#1c1a16;max-width:560px">
    ${parrafos.map((p) => `<p style="margin:0 0 14px">${esc(p)}</p>`).join("")}
    <p style="margin:20px 0 0;color:#5d574d">Equipo Ferrepega · <a href="https://ferrepega.cl" style="color:#1c1a16">ferrepega.cl</a></p>
  </div>`;
  return { asunto, html, texto: [...parrafos, firma].join("\n\n") };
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
      r.donde_nos_vio ? fila("Dónde nos vio", r.donde_nos_vio) : "",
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

  const aviso = await enviar({ from: env("AVISO_DESDE"), to: [env("AVISO_PARA")], subject: asunto, html });

  let respuestaOk = true;
  const resp = respuesta(table, r);
  if (resp) {
    respuestaOk = await enviar({
      from: env("RESPUESTA_DESDE") || env("AVISO_DESDE"),
      to: [r.correo],
      reply_to: env("RESPONDER_A") || undefined,
      subject: resp.asunto,
      html: resp.html,
      text: resp.texto,
    });
  }
  if (!aviso || !respuestaOk) return new Response("Fallo un envío", { status: 502 });
  return new Response("OK", { status: 200 });
});
