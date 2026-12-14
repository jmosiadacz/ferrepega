// Respuesta automática con el enlace para completar la ficha (pedido de JOSE, 14 dic 2026).
// La llama el workflow de Kapso "Enlace ficha Ferrepega" cada vez que un postulante escribe al WhatsApp.
// No manda mensajes: solo decide. Si el teléfono tiene ficha incompleta y nunca recibió su enlace,
// marca enlace_ficha_enviado (en todas sus postulaciones) y devuelve el texto; Kapso lo manda
// dentro de las 24 horas que abrió el mensaje del postulante, sin costo.
// Si JOSE ya lo mandó con el botón del panel, enlace_ficha_enviado ya está marcado y no se repite.
//
// Secrets: ENLACE_CLAVE (la misma que usa la función de Kapso en el encabezado x-clave).
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY las pone Supabase. SITIO opcional (https://ferrepega.cl).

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

// "+56 9 1234 5678", "56912345678" o "912345678" -> "+56912345678"; otro país -> null
export function telefonoChileno(s: string) {
  const d = String(s ?? "").replace(/\D/g, "");
  if (/^569\d{8}$/.test(d)) return `+${d}`;
  if (/^9\d{8}$/.test(d)) return `+56${d}`;
  return null;
}

export function primerNombre(nombre: string) {
  const n = (nombre || "").trim().split(/\s+/)[0] ?? "";
  return n ? n.charAt(0).toLocaleUpperCase("es-CL") + n.slice(1).toLocaleLowerCase("es-CL") : "";
}

export function texto(nombre: string, enlace: string) {
  return `¡Gracias por responder${nombre ? ", " + nombre : ""}! Este es tu enlace para terminar tu ficha en Ferrepega, toma dos minutos: ${enlace}`;
}

const nada = (motivo: string) => Response.json({ enviar: false, motivo });

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Método no permitido", { status: 405 });
  if (!env("ENLACE_CLAVE") || req.headers.get("x-clave") !== env("ENLACE_CLAVE")) {
    return new Response("No autorizado", { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const tel = telefonoChileno(body?.telefono);
  if (!tel) return nada("telefono no chileno");

  const r = await sb(
    `/rest/v1/postulantes?telefono=eq.${encodeURIComponent(tel)}&estado=neq.descartado` +
      `&select=id,nombre,token_ficha,enlace_ficha_enviado&order=creado.desc`,
  );
  const p: { id: string; nombre: string; token_ficha: string | null; enlace_ficha_enviado: string | null }[] =
    r.ok ? await r.json() : [];
  if (!p.length) return nada("no es postulante");
  if (p.some((x) => x.enlace_ficha_enviado)) return nada("ya recibio su enlace");
  const token = p.find((x) => x.token_ficha)?.token_ficha;
  if (!token) return nada("sin enlace");
  const f = await sb("/rest/v1/rpc/ficha_pendiente", { method: "POST", body: JSON.stringify({ p_token: token }) });
  const fp = f.ok ? await f.json() : null;
  if (!fp?.falta?.length && !fp?.pide_consentimiento) return nada("ficha completa y con consentimiento");

  // Reserva antes de devolver el texto: si llegan dos mensajes seguidos, solo uno lo manda.
  const res = await sb(
    `/rest/v1/postulantes?telefono=eq.${encodeURIComponent(tel)}&enlace_ficha_enviado=is.null&select=id`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ enlace_ficha_enviado: new Date().toISOString() }) },
  );
  if (!res.ok || !(await res.json()).length) return nada("ya reservado");

  const enlace = `${env("SITIO") || "https://ferrepega.cl"}/completar/#${token}`;
  return Response.json({ enviar: true, texto: texto(primerNombre(p[0].nombre), enlace) });
});
