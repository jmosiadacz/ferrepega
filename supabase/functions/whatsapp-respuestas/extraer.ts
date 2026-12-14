// Lee la respuesta que un postulante escribe por WhatsApp y saca los datos de su ficha.
// Sin red ni Supabase: así se puede probar sola (extraer.test.ts).

export type Campo =
  | "comuna" | "anos_experiencia" | "ultimo_trabajo" | "licencia"
  | "productos" | "disponibilidad" | "sueldo_esperado";

export type Datos = {
  comuna?: string;
  anos_experiencia?: string;
  ultimo_trabajo?: string;
  licencia_clase?: string;
  licencia_vigente?: "si" | "no";
  productos?: string;
  disponibilidad?: string;
  sueldo_esperado?: string;
};

// Mismo orden de las preguntas del WhatsApp y de la función ficha_pendiente.
export const ORDEN: Campo[] = [
  "comuna", "anos_experiencia", "ultimo_trabajo", "licencia", "productos", "disponibilidad", "sueldo_esperado",
];

const CLASES = ["B", "A1", "A2", "A3", "A4", "A5", "C", "D"];

export function limpiar(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

// "650 mil", "$650.000", "650000", "1 millón", "1,2 millones" -> "650000"
export function sueldo(s: string): string | undefined {
  const t = s.toLowerCase().replace(/\$/g, "").trim();
  const mill = t.match(/(\d+(?:[.,]\d+)?)\s*(mill[oó]n|millones|palo|palos)/);
  if (mill) return String(Math.round(Number(mill[1].replace(",", ".")) * 1_000_000));
  const mil = t.match(/(\d{2,3})\s*(mil|lucas|k)\b/);
  if (mil) return String(Number(mil[1]) * 1000);
  const n = t.match(/\d{1,3}(?:[.\s]\d{3})+|\d{5,8}/);
  if (n) {
    const v = Number(n[0].replace(/[.\s]/g, ""));
    if (v >= 100_000 && v <= 20_000_000) return String(v);
  }
  return undefined;
}

export function anos(s: string): string | undefined {
  const t = s.toLowerCase();
  if (/\b(ninguno|ninguna|sin experiencia|nada|cero)\b/.test(t)) return "0";
  const m = t.match(/\b(\d{1,2})\b/);
  if (m && Number(m[1]) <= 60) return m[1];
  if (/\bun año\b|\buno\b/.test(t)) return "1";
  return undefined;
}

export function licencia(s: string): Pick<Datos, "licencia_clase" | "licencia_vigente"> {
  const t = s.toUpperCase();
  const out: Pick<Datos, "licencia_clase" | "licencia_vigente"> = {};
  const m = t.match(/\b(A[1-5]|B|C|D)\b/);
  if (m && CLASES.includes(m[1])) out.licencia_clase = m[1];
  const low = s.toLowerCase();
  if (/(no\s+(est[aá]\s+)?vigente|vencid)/.test(low)) out.licencia_vigente = "no";
  else if (/(vigente|al d[ií]a|\bs[ií]\b)/.test(low)) out.licencia_vigente = "si";
  return out;
}

// Pone un texto suelto en el campo que corresponde, con su formato.
export function asignar(campo: Campo, texto: string, datos: Datos) {
  const v = limpiar(texto);
  if (!v) return;
  switch (campo) {
    case "comuna": datos.comuna = v.slice(0, 60); break;
    case "anos_experiencia": { const a = anos(v); if (a) datos.anos_experiencia = a; break; }
    case "ultimo_trabajo": datos.ultimo_trabajo = v.slice(0, 160); break;
    case "licencia": Object.assign(datos, licencia(v)); break;
    case "productos": datos.productos = v.slice(0, 200); break;
    case "disponibilidad": datos.disponibilidad = v.slice(0, 80); break;
    case "sueldo_esperado": { const s = sueldo(v); if (s) datos.sueldo_esperado = s; break; }
  }
}

// Respuestas numeradas ("1. Maipú\n2. 3 años ...") en el orden en que se preguntaron.
// Si falta un solo dato y no hay números, todo el mensaje es la respuesta a ese dato.
export function extraerSimple(texto: string, falta: Campo[]): Datos {
  const datos: Datos = {};
  const preguntas = ORDEN.filter((c) => falta.includes(c));
  const partes = [...texto.matchAll(/(?:^|\n|\s)(\d)\s*[.)\-:]\s*([^\n]*?)(?=(?:\n|\s)\d\s*[.)\-:]|\n|$)/g)];
  if (partes.length >= 2) {
    for (const [, n, valor] of partes) {
      const campo = preguntas[Number(n) - 1];
      if (campo) asignar(campo, valor, datos);
    }
    return datos;
  }
  // Un "sí", "ok" o "hola" contesta la invitación a completar la ficha: no es un dato.
  if (preguntas.length === 1 && !esSaludo(texto)) asignar(preguntas[0], texto, datos);
  return datos;
}

export function esSaludo(texto: string) {
  const t = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zñ ]/g, " ").trim();
  return t.length < 3 || /^((si|ok|okay|oki|dale|hola|gracias|bueno|ya|claro|listo|buenas|buenos dias|buenas tardes|me interesa|por favor|porfa)\s*)+$/.test(t);
}
