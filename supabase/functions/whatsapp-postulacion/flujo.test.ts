// Pruebas del flujo. Corren con Deno (`deno test`) o con Node 22+:
//   node --experimental-strip-types --test supabase/functions/whatsapp-postulacion/flujo.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  avanzar, filaPostulante, comunaCorta, licenciaDe, telefonoChileno, leerCargo,
  BIENVENIDA, P1, P2, P3, P4_CHOFER, P4_OTROS, P5, AUDIO, AUDIO_RECORDATORIO, CV, CIERRE, BORRADO, SOLO_TEXTO,
  type Sesion, type Entrada,
} from "./flujo.ts";

const texto = (t: string): Entrada => ({ tipo: "texto", texto: t });
const cuerpo = (m: any) => m.texto;

function charla(entradas: Entrada[]) {
  let s: Sesion = { paso: "nuevo", datos: {} };
  const salidas: string[][] = [];
  let accion: string | undefined;
  for (const e of entradas) {
    const r = avanzar(s, e);
    s = r.sesion;
    salidas.push(r.mensajes.map(cuerpo));
    if (r.accion) accion = r.accion;
  }
  return { s, salidas, accion };
}

test("conversación completa de un chofer", () => {
  const { s, salidas, accion } = charla([
    texto("Hola, vi el cartel"),
    { tipo: "respuesta", id: "acepto", texto: "ACEPTO" },
    { tipo: "respuesta", id: "cargo_chofer", texto: "Chofer" },
    texto("Maipú, hasta Santiago centro"),
    texto("Chofer en Sodimac 2 años, salí porque cerraron la sucursal"),
    texto("Tengo A4 y B"),
    texto("Desde el lunes"),
    { tipo: "audio", media: { id: "123", mime: "audio/ogg; codecs=opus" } },
    { tipo: "respuesta", id: "no_cv", texto: "No tengo CV" },
  ]);
  assert.deepEqual(salidas, [[BIENVENIDA], [P1], [P2], [P3], [P4_CHOFER], [P5], [AUDIO], [CV], [CIERRE]]);
  assert.equal(accion, "guardar");
  assert.equal(s.paso, "listo");
  assert.equal(s.datos.cargo, "Chofer");
  assert.equal(s.datos.audio?.id, "123");

  const f = filaPostulante(s.datos, { telefono: "+56912345678", nombrePerfil: "Juan Pérez", audioPath: "2026-12/a.ogg" });
  assert.equal(f.nombre, "Juan Pérez");
  assert.equal(f.comuna, "Maipú");
  assert.equal(f.licencia_clase, "A4");
  assert.equal(f.productos, null);
  assert.equal(f.origen, "whatsapp");
  assert.equal(f.anos_experiencia, null);
  assert.equal(f.disponibilidad, "Desde el lunes");
});

test("vendedor escrito a mano, otro cargo, foto de CV", () => {
  const { s, salidas } = charla([
    texto("hola"), texto("acepto"), texto("vendedor de industria"),
    texto("La Florida"), texto("Vendedor en Chilemat"), texto("Sé de fierro y cemento, uso SAP"), texto("ya"),
    texto("no tengo audio"), texto("saltar"),
    { tipo: "imagen", media: { id: "9", mime: "image/jpeg" } },
  ]);
  assert.deepEqual(salidas[4], [P4_OTROS]);
  assert.deepEqual(salidas[7], [AUDIO_RECORDATORIO]);
  assert.deepEqual(salidas[8], [CV]);
  assert.equal(s.datos.cargo, "Vendedor industrial");
  assert.equal(s.datos.cv?.id, "9");
  const f = filaPostulante(s.datos, { telefono: "+56912345678" });
  assert.equal(f.productos, "Sé de fierro y cemento, uso SAP");
  assert.equal(f.nombre, "Sin nombre (WhatsApp)");
});

test("cargo otro pregunta cuál", () => {
  const { s } = charla([texto("hola"), texto("Acepto."), { tipo: "respuesta", id: "cargo_otro", texto: "Otro" }, texto("guardia")]);
  assert.equal(s.datos.cargo, "Guardia");
  assert.equal(s.paso, "p2");
});

test("sin ACEPTO no avanza", () => {
  const { s, salidas } = charla([texto("hola"), texto("cuánto pagan?")]);
  assert.equal(s.paso, "consentimiento");
  assert.deepEqual(salidas[1], [BIENVENIDA]);
});

test("BORRAR en cualquier momento", () => {
  const r = avanzar({ paso: "p3", datos: { cargo: "Cajero" } }, texto("BORRAR"));
  assert.equal(r.accion, "borrar");
  assert.deepEqual(r.mensajes.map(cuerpo), [BORRADO]);
  assert.deepEqual(r.sesion, { paso: "nuevo", datos: {} });
});

test("pide texto si mandan audio en una pregunta", () => {
  const r = avanzar({ paso: "p2", datos: {} }, { tipo: "audio", media: { id: "1", mime: "audio/ogg" } });
  assert.deepEqual(r.mensajes.map(cuerpo), [SOLO_TEXTO, P2]);
});

test("POSTULAR de nuevo después de inscrito", () => {
  const r = avanzar({ paso: "listo", datos: { cargo: "Cajero" } }, texto("postular"));
  assert.equal(r.sesion.paso, "p1");
});

test("límites de la tabla y de WhatsApp", () => {
  assert.ok(BIENVENIDA.length <= 600, "consentimiento_texto máx 600");
  assert.ok(AUDIO.length <= 1024);
  assert.equal(telefonoChileno("56955284862"), "+56955284862");
  assert.equal(telefonoChileno("5491122334455"), null);
  assert.equal(comunaCorta("Puente Alto y me muevo a todo Santiago"), "Puente Alto");
  assert.equal(licenciaDe("clase b nomás"), "B");
  assert.equal(licenciaDe("no tengo"), null);
  assert.deepEqual(leerCargo(texto("cajera")), { valor: "Cajero" });
  const r = avanzar({ paso: "p1", datos: {} }, texto("x")) ;
  for (const m of r.mensajes) if (m.tipo === "lista") m.filas.forEach((f) => assert.ok(f.titulo.length <= 24));
});
