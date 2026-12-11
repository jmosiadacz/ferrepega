// Respuesta de la ferretería al seguimiento de contratación (pedido de JOSE, 11 dic 2026).
// La página ferrepega.cl/contratacion/?t=<token> llama aquí:
//   GET  ?t=<token>                       -> a quién presentamos y si ya respondió
//   POST {t, contratado, sueldo_acordado} -> guarda la respuesta (una sola vez)
// Si contrató, el postulante pasa a "contratado" y el equipo recibe un correo con el
// monto a cobrar: pago único del 10 % del sueldo acordado más IVA.
// Desactivar "Verify JWT": la ferretería no tiene sesión; el token del enlace es la llave.
// Usa RESEND_API_KEY, AVISO_DESDE y AVISO_PARA (los mismos de aviso-registro).

const env = (k: string) => Deno.env.get(k) ?? "";
const ORIGENES = ["https://ferrepega.cl", "https://www.ferrepega.cl", "https://ferrepega.pages.dev"];
const esUuid = (t: unknown) => typeof t === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(t);
const pesos = (n: number) => "$" + n.toLocaleString("es-CL");
const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!
  );

function cors(req: Request) {
  const o = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ORIGENES.includes(o) ? o : ORIGENES[0],
    "Access-Control-Allow-Headers": "apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}
const responder = (req: Request, estado: number, datos: unknown) =>
  new Response(JSON.stringify(datos), { status: estado, headers: { ...cors(req), "Content-Type": "application/json" } });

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

type Envio = {
  id: string; postulante_id: string; ferreteria: string | null; para: string;
  contratado: boolean | null; sueldo_acordado: number | null;
  postulantes: { nombre: string; cargo: string } | null;
};
async function buscar(token: string): Promise<Envio | null> {
  const r = await rest(`envios_postulantes?seguimiento_token=eq.${token}&select=id,postulante_id,ferreteria,para,contratado,sueldo_acordado,postulantes(nombre,cargo)`);
  return r.ok ? (await r.json())[0] ?? null : null;
}
// Lo que ve la ferretería: solo el primer nombre del postulante y el cargo.
const vista = (e: Envio) => ({
  postulante: String(e.postulantes?.nombre ?? "").trim().split(/\s+/)[0],
  cargo: e.postulantes?.cargo ?? "",
  ferreteria: e.ferreteria,
  respondido: e.contratado !== null,
  contratado: e.contratado,
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });

  if (req.method === "GET") {
    const t = new URL(req.url).searchParams.get("t");
    if (!esUuid(t)) return responder(req, 400, { error: "Enlace inválido" });
    const e = await buscar(t!);
    if (!e) return responder(req, 404, { error: "Enlace no encontrado" });
    return responder(req, 200, vista(e));
  }
  if (req.method !== "POST") return responder(req, 405, { error: "Método no permitido" });

  let d: { t?: string; contratado?: boolean; sueldo_acordado?: number };
  try { d = await req.json(); } catch { return responder(req, 400, { error: "Datos inválidos" }); }
  if (!esUuid(d.t) || typeof d.contratado !== "boolean") return responder(req, 400, { error: "Datos inválidos" });
  let sueldo: number | null = null;
  if (d.contratado) {
    sueldo = Math.round(Number(d.sueldo_acordado));
    if (!Number.isFinite(sueldo) || sueldo < 100000 || sueldo > 20000000) {
      return responder(req, 400, { error: "Escribe el sueldo bruto mensual acordado, en pesos" });
    }
  }
  const e = await buscar(d.t!);
  if (!e) return responder(req, 404, { error: "Enlace no encontrado" });
  if (e.contratado !== null) return responder(req, 409, { error: "Esta consulta ya fue respondida", ...vista(e) });

  // Solo se guarda si nadie respondió antes (evita doble respuesta).
  const ahora = new Date().toISOString();
  const u = await rest(`envios_postulantes?id=eq.${e.id}&contratado=is.null`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ contratado: d.contratado, sueldo_acordado: sueldo, confirmado_en: ahora, confirmado_por: "ferreteria" }),
  });
  const filas = u.ok ? await u.json() : [];
  if (!filas.length) return responder(req, 409, { error: "Esta consulta ya fue respondida" });

  if (d.contratado) {
    await rest(`postulantes?id=eq.${e.postulante_id}`, { method: "PATCH", body: JSON.stringify({ estado: "contratado" }) });
    const cobro = filas[0].cobro_total as number;
    const nombre = e.postulantes?.nombre ?? "el postulante";
    const lineas = [
      `${e.ferreteria ?? e.para} confirmó que contrató a ${nombre} (${e.postulantes?.cargo ?? ""}).`,
      `Sueldo acordado: ${pesos(sueldo!)}.`,
      `A cobrar (10 % + IVA): ${pesos(cobro)}.`,
      `Correo de la ferretería: ${e.para}.`,
    ];
    const aviso = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env("AVISO_DESDE") || "Ferrepega avisos <avisos@ferrepega.cl>",
        to: [env("AVISO_PARA") || "contacto@ferrepega.cl"],
        subject: `Contratación confirmada: ${nombre}. Cobrar ${pesos(cobro)}`,
        html: lineas.map((l) => `<p style="margin:0 0 10px">${esc(l)}</p>`).join(""),
        text: lineas.join("\n"),
      }),
    });
    if (!aviso.ok) console.error("Resend aviso", aviso.status, await aviso.text());
  }
  return responder(req, 200, { ok: true, ...vista({ ...e, contratado: d.contratado }) });
});
