// Seguimiento de contratación (pedido de JOSE, 11 dic 2026).
// A los 7 días de presentar un postulante por correo, le pregunta a la ferretería
// si lo contrató. El correo trae un botón a ferrepega.cl/contratacion/?t=<token>,
// donde la ferretería responde Sí o No (y el sueldo acordado si dice Sí).
//
// La llama pg_cron una vez al día (ver supabase/manual/programar_seguimiento.sql)
// con la cabecera x-webhook-secreto igual a WEBHOOK_SECRETO. Nadie más puede llamarla.
// Usa los secrets RESEND_API_KEY, RESPUESTA_DESDE, RESPONDER_A, WHATSAPP_VISIBLE.
// Variables opcionales: SEGUIMIENTO_DIAS (7 por defecto), SEGUIMIENTO_LIMITE (30 por corrida).

const env = (k: string) => Deno.env.get(k) ?? "";
const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );
const SITIO = "https://ferrepega.cl";
// Direcciones de prueba o del propio equipo: no se les hace seguimiento.
const SIN_SEGUIMIENTO = /@(resend\.dev|ferrepega\.cl)$/i;

function rest(ruta: string, init: RequestInit = {}) {
  return fetch(`${env("SUPABASE_URL")}/rest/v1/${ruta}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      apikey: env("SUPABASE_SERVICE_ROLE_KEY"),
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

function fechaCorta(iso: string) {
  return new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  const secreto = env("WEBHOOK_SECRETO");
  if (!secreto || req.headers.get("x-webhook-secreto") !== secreto) return new Response("Sin permiso", { status: 401 });

  const dias = Math.max(1, Number(env("SEGUIMIENTO_DIAS") || 7));
  const limite = Math.min(100, Math.max(1, Number(env("SEGUIMIENTO_LIMITE") || 30)));
  const corte = new Date(Date.now() - dias * 86400000).toISOString();
  const r = await rest(
    `envios_postulantes?canal=eq.correo&contratado=is.null&seguimiento_enviado_en=is.null` +
      `&creado=lte.${encodeURIComponent(corte)}&order=creado.asc&limit=${limite}` +
      `&select=id,creado,para,ferreteria,seguimiento_token,postulantes(nombre,cargo,estado)`,
  );
  if (!r.ok) {
    console.error("Lectura de envíos", r.status, await r.text());
    return new Response("Error al leer", { status: 500 });
  }
  const pendientes: Array<{
    id: string; creado: string; para: string; ferreteria: string | null; seguimiento_token: string;
    postulantes: { nombre: string; cargo: string; estado: string } | null;
  }> = await r.json();

  const wa = env("WHATSAPP_VISIBLE") || "+56 9 5528 4862";
  let enviados = 0, omitidos = 0;
  for (const e of pendientes) {
    const p = e.postulantes;
    // Sin postulante, dirección de prueba o postulante ya descartado: se marca y no se escribe.
    if (!p || SIN_SEGUIMIENTO.test(e.para) || p.estado === "descartado") {
      await rest(`envios_postulantes?id=eq.${e.id}`, { method: "PATCH", body: JSON.stringify({ seguimiento_enviado_en: new Date().toISOString() }) });
      omitidos++; continue;
    }
    const enlace = `${SITIO}/contratacion/?t=${e.seguimiento_token}`;
    const asunto = `¿Contrataste a ${p.nombre}? Cuéntanos en un clic`;
    const parrafos = [
      "Hola:",
      `El ${fechaCorta(e.creado)} te presentamos a ${p.nombre} para el cargo de ${p.cargo}` +
        (e.ferreteria ? ` en ${e.ferreteria}` : "") + ". ¿Lo contrataste?",
      "Responde con el botón. Te toma un minuto y nos ayuda a seguir enviándote buenos candidatos.",
    ];
    const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.55;color:#1c1a16;max-width:600px">
      <div style="background:#ffc61a;padding:12px 16px;border-radius:8px 8px 0 0;font-weight:900;letter-spacing:.04em;font-size:18px">FERREPEGA</div>
      <div style="border:2px solid #ffc61a;border-top:0;border-radius:0 0 8px 8px;padding:18px 16px">
      ${parrafos.map((t) => `<p style="margin:0 0 14px">${esc(t)}</p>`).join("")}
      <p style="margin:18px 0"><a href="${esc(enlace)}" style="display:inline-block;background:#1c1a16;color:#ffc61a;font-weight:800;text-decoration:none;padding:12px 20px;border-radius:8px">Responder</a></p>
      <p style="margin:0 0 14px;color:#5d574d">Si prefieres, responde este correo o escríbenos por WhatsApp al ${esc(wa)}.</p>
      <p style="margin:20px 0 0">Saludos,<br><b>Equipo Ferrepega</b><br><a href="${SITIO}" style="color:#1c1a16">ferrepega.cl</a></p>
      </div></div>`;
    const texto = [...parrafos, `Responder: ${enlace}`, `Si prefieres, responde este correo o escríbenos por WhatsApp al ${wa}.`, "Saludos,\nEquipo Ferrepega"].join("\n\n");
    const envio = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env("RESPUESTA_DESDE") || "Ferrepega <contacto@ferrepega.cl>",
        to: [e.para],
        bcc: env("RESPONDER_A") ? [env("RESPONDER_A")] : undefined,
        reply_to: env("RESPONDER_A") || undefined,
        subject: asunto, html, text: texto,
      }),
    });
    if (!envio.ok) { console.error("Resend", e.id, envio.status, await envio.text()); continue; }
    await rest(`envios_postulantes?id=eq.${e.id}`, { method: "PATCH", body: JSON.stringify({ seguimiento_enviado_en: new Date().toISOString() }) });
    enviados++;
  }
  return new Response(JSON.stringify({ revisados: pendientes.length, enviados, omitidos }), { headers: { "Content-Type": "application/json" } });
});
