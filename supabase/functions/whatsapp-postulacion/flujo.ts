// Conversación del asistente de postulación por WhatsApp.
// Lógica pura, sin red ni base de datos, para poder probarla sola
// (flujo.test.ts). index.ts la usa para responder a cada mensaje.
//
// Los textos son los que JOSE aprobó el 5 dic 2026 en el chat del proyecto.

export const BIENVENIDA =
  "Hola, te habla Ferrepega 👷 Conectamos a personas que buscan pega con ferreterías de la zona. " +
  "Para inscribirte te hago 5 preguntas cortas. Tus datos los ve solo Ferrepega y se comparten con una " +
  "ferretería únicamente si calzas con un cargo. Los guardamos hasta 12 meses y puedes pedir que los " +
  "borremos cuando quieras escribiendo BORRAR. Si estás de acuerdo, responde ACEPTO.";

export const P1 =
  "¿A qué cargo postulas? Chofer, bodeguero, vendedor de mesón, vendedor de industria, administrativo, cajero u otro.";
export const P1_OTRO = "¿Cuál cargo?";
export const P2 = "¿En qué comuna vives y hasta dónde podrías moverte para trabajar?";
export const P3 = "¿En qué fue tu último trabajo, cuánto tiempo estuviste y por qué saliste?";
export const P4_CHOFER = "¿Qué licencia tienes?";
export const P4_OTROS =
  "¿Qué sistemas o productos manejas, por ejemplo caja, inventario o materiales de construcción?";
export const P5 = "¿Desde cuándo puedes empezar?";
export const AUDIO =
  "Último paso: mándanos un audio de máximo 1 minuto. Dinos tu nombre y cuéntanos por qué quieres " +
  "trabajar en una ferretería. Puede ser porque ya trabajaste en una, porque sabes de construcción o " +
  "herramientas, o porque buscas algo estable cerca de tu casa. Habla tranquilo, no tiene que salir perfecto.";
export const AUDIO_RECORDATORIO =
  "Para terminar necesito tu audio. Si no puedes grabarlo ahora, escribe SALTAR.";
export const CV = "Si tienes CV, mándalo aquí en PDF o foto. Si no tienes, no pasa nada.";
export const CIERRE =
  "¡Gracias! Ya quedaste inscrito en Ferrepega. Te escribimos cuando aparezca un cargo que calce contigo.";
export const YA_INSCRITO =
  "Ya quedaste inscrito en Ferrepega. Te escribimos cuando aparezca un cargo que calce contigo. " +
  "Si quieres postular a otro cargo escribe POSTULAR, y si quieres que borremos tus datos escribe BORRAR.";
export const SOLO_TEXTO = "Respóndeme con un mensaje de texto, por favor.";
export const BORRADO =
  "Listo, borramos tus datos de Ferrepega. Si algún día quieres volver a postular, escríbenos.";

// Cargos de la pregunta 1. "valor" es como queda en la base, igual que el formulario web (config.js).
export const CARGOS = [
  { id: "chofer", titulo: "Chofer", valor: "Chofer", claves: ["chofer", "conductor"] },
  { id: "bodeguero", titulo: "Bodeguero", valor: "Bodeguero", claves: ["bodeguero", "bodega"] },
  { id: "meson", titulo: "Vendedor de mesón", valor: "Vendedor de mesón", claves: ["meson", "mesonero"] },
  { id: "industria", titulo: "Vendedor de industria", valor: "Vendedor industrial", claves: ["industria", "industrial", "terreno"] },
  { id: "administrativo", titulo: "Administrativo", valor: "Administrativo", claves: ["administrativo", "administrativa", "oficina"] },
  { id: "cajero", titulo: "Cajero", valor: "Cajero", claves: ["cajero", "cajera", "caja"] },
  { id: "otro", titulo: "Otro", valor: "Otro", claves: ["otro", "otra"] },
] as const;

export type Paso =
  | "nuevo" | "consentimiento" | "p1" | "p1_otro" | "p2" | "p3" | "p4" | "p5" | "audio" | "cv" | "listo";

export type Media = { id: string; mime: string; nombre?: string };

export type Datos = {
  cargo?: string;
  p2?: string;
  p3?: string;
  p4?: string;
  p5?: string;
  audio?: Media;
  cv?: Media;
};

export type Sesion = { paso: Paso; datos: Datos };

export type Entrada =
  | { tipo: "texto"; texto: string }
  | { tipo: "respuesta"; id: string; texto: string } // botón o lista
  | { tipo: "audio"; media: Media }
  | { tipo: "documento"; media: Media }
  | { tipo: "imagen"; media: Media }
  | { tipo: "otro" };

export type Mensaje =
  | { tipo: "texto"; texto: string }
  | { tipo: "botones"; texto: string; botones: { id: string; titulo: string }[] }
  | { tipo: "lista"; texto: string; boton: string; filas: { id: string; titulo: string }[] };

export type Resultado = {
  sesion: Sesion;
  mensajes: Mensaje[];
  accion?: "guardar" | "borrar";
};

export const normal = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ").trim();

const txt = (texto: string): Mensaje => ({ tipo: "texto", texto });

const preguntaCargo: Mensaje = {
  tipo: "lista",
  texto: P1,
  boton: "Elegir cargo",
  filas: CARGOS.map((c) => ({ id: "cargo_" + c.id, titulo: c.titulo })),
};
const bienvenida: Mensaje = { tipo: "botones", texto: BIENVENIDA, botones: [{ id: "acepto", titulo: "ACEPTO" }] };
const preguntaCv: Mensaje = { tipo: "botones", texto: CV, botones: [{ id: "no_cv", titulo: "No tengo CV" }] };

function pregunta(paso: Paso, datos: Datos): Mensaje {
  switch (paso) {
    case "nuevo":
    case "consentimiento": return bienvenida;
    case "p1": return preguntaCargo;
    case "p1_otro": return txt(P1_OTRO);
    case "p2": return txt(P2);
    case "p3": return txt(P3);
    case "p4": return txt(datos.cargo === "Chofer" ? P4_CHOFER : P4_OTROS);
    case "p5": return txt(P5);
    case "audio": return txt(AUDIO);
    case "cv": return preguntaCv;
    case "listo": return txt(YA_INSCRITO);
  }
}

// Reconoce el cargo de un botón de lista o de un texto libre.
export function leerCargo(e: Entrada): { valor: string } | { otro: true } | null {
  if (e.tipo === "respuesta" && e.id.startsWith("cargo_")) {
    const c = CARGOS.find((c) => "cargo_" + c.id === e.id);
    if (c) return c.id === "otro" ? { otro: true } : { valor: c.valor };
  }
  if (e.tipo !== "texto" && e.tipo !== "respuesta") return null;
  const t = normal(e.texto);
  if (!t) return null;
  if (/^(otro|otra|otro cargo)$/.test(t)) return { otro: true };
  const palabras = t.split(" ");
  const c = CARGOS.find((c) => c.id !== "otro" && c.claves.some((k) => palabras.includes(k)));
  if (c) return { valor: c.valor };
  // Cualquier otro texto se guarda tal cual como cargo.
  return { valor: limpiarCargo(e.texto) };
}

function limpiarCargo(s: string) {
  const t = s.trim().replace(/\s+/g, " ").slice(0, 80);
  return t.length < 2 ? "Otro" : t.charAt(0).toUpperCase() + t.slice(1);
}

const textoDe = (e: Entrada) => (e.tipo === "texto" || e.tipo === "respuesta" ? e.texto.trim() : "");

// Avanza la conversación con un mensaje entrante.
export function avanzar(s: Sesion, e: Entrada): Resultado {
  const t = normal(textoDe(e));

  // BORRAR funciona en cualquier momento, como promete la bienvenida.
  if (t === "borrar" || t === "borrar mis datos") {
    return { sesion: { paso: "nuevo", datos: {} }, mensajes: [txt(BORRADO)], accion: "borrar" };
  }

  const d: Datos = { ...s.datos };
  const ir = (paso: Paso, accion?: "guardar"): Resultado => ({
    sesion: { paso, datos: paso === "nuevo" || paso === "consentimiento" ? {} : d },
    mensajes: [pregunta(paso, d)],
    ...(accion ? { accion } : {}),
  });
  const repetir = (extra?: string): Resultado => ({
    sesion: { paso: s.paso, datos: d },
    mensajes: extra ? [txt(extra), pregunta(s.paso, d)] : [pregunta(s.paso, d)],
  });
  const pideTexto = (): string | null => {
    const v = textoDe(e);
    return v.length >= 1 ? v.slice(0, 500) : null;
  };

  switch (s.paso) {
    case "nuevo":
      return ir("consentimiento");

    case "consentimiento":
      if ((e.tipo === "respuesta" && e.id === "acepto") || /^(si )?acepto( si)?$/.test(t)) return ir("p1");
      return repetir();

    case "p1": {
      const c = leerCargo(e);
      if (!c) return repetir();
      if ("otro" in c) return ir("p1_otro");
      d.cargo = c.valor;
      return ir("p2");
    }

    case "p1_otro": {
      const v = pideTexto();
      if (!v) return repetir(SOLO_TEXTO);
      d.cargo = limpiarCargo(v);
      return ir("p2");
    }

    case "p2": case "p3": case "p4": case "p5": {
      const v = pideTexto();
      if (!v) return repetir(SOLO_TEXTO);
      d[s.paso] = v;
      const sig: Record<string, Paso> = { p2: "p3", p3: "p4", p4: "p5", p5: "audio" };
      return ir(sig[s.paso]);
    }

    case "audio":
      if (e.tipo === "audio") {
        d.audio = e.media;
        return ir("cv");
      }
      if (t === "saltar") return ir("cv");
      return { sesion: { paso: "audio", datos: d }, mensajes: [txt(AUDIO_RECORDATORIO)] };

    case "cv":
      if (e.tipo === "documento" || e.tipo === "imagen") {
        if (cvAceptado(e.media.mime)) d.cv = e.media;
        return { sesion: { paso: "listo", datos: d }, mensajes: [txt(CIERRE)], accion: "guardar" };
      }
      // Cualquier respuesta de texto ("No tengo CV", "no", etc.) cierra sin CV.
      if (e.tipo === "texto" || e.tipo === "respuesta") {
        return { sesion: { paso: "listo", datos: d }, mensajes: [txt(CIERRE)], accion: "guardar" };
      }
      return repetir();

    case "listo":
      if (t === "postular") return ir("p1");
      return repetir();
  }
}

export const cvAceptado = (mime: string) =>
  /^(application\/pdf|image\/jpeg|image\/png)$/.test(mime.split(";")[0].trim());

// ---------- De la conversación a una fila de public.postulantes ----------

export function telefonoChileno(waId: string): string | null {
  const n = waId.replace(/\D/g, "");
  return /^569\d{8}$/.test(n) ? "+" + n : null;
}

// "Maipú, pero puedo ir hasta Santiago centro" -> "Maipú"
export function comunaCorta(p2: string): string {
  const corte = p2.split(/[,.;\n]| y | hasta | pero | o /i)[0].trim();
  const base = corte.length >= 2 ? corte : p2.trim();
  return base.slice(0, 60).padEnd(2, ".");
}

export function licenciaDe(p4: string): string | null {
  const m = p4.toUpperCase().match(/\b(A[1-5]|B|C|D|E|F)\b/);
  return m ? m[1] : null;
}

export type FilaPostulante = Record<string, unknown>;

export function filaPostulante(
  d: Datos,
  opciones: { telefono: string; nombrePerfil?: string; audioPath?: string | null; cvPath?: string | null },
): FilaPostulante {
  const nombre = (opciones.nombrePerfil ?? "").trim().slice(0, 120);
  const esChofer = d.cargo === "Chofer";
  return {
    nombre: nombre.length >= 2 ? nombre : "Sin nombre (WhatsApp)",
    telefono: opciones.telefono,
    comuna: comunaCorta(d.p2 ?? "Sin dato"),
    cargo: (d.cargo ?? "Otro").slice(0, 80),
    anos_experiencia: null,
    ultimo_trabajo: (d.p3 ?? "").slice(0, 160),
    licencia_clase: esChofer ? licenciaDe(d.p4 ?? "") : null,
    licencia_vigente: null,
    productos: esChofer ? null : (d.p4 ?? "").slice(0, 200) || null,
    disponibilidad: (d.p5 ?? "").slice(0, 80) || "Sin dato",
    cv_path: opciones.cvPath ?? null,
    audio_path: opciones.audioPath ?? null,
    origen: "whatsapp",
    estado: "nuevo",
    consentimiento_texto: BIENVENIDA,
    respuestas: {
      cargo: d.cargo ?? null,
      comuna_y_movilidad: d.p2 ?? null,
      ultimo_trabajo: d.p3 ?? null,
      requisito_clave: d.p4 ?? null,
      disponibilidad: d.p5 ?? null,
    },
  };
}
