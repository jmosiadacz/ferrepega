import { test } from "node:test";
import assert from "node:assert/strict";
import { extraerSimple, sueldo, licencia, anos } from "./extraer.ts";

const todo = ["comuna", "anos_experiencia", "ultimo_trabajo", "productos", "disponibilidad", "sueldo_esperado"] as const;

test("respuesta numerada en líneas", () => {
  const d = extraerSimple("1. Maipú\n2. 3 años\n3. Sodimac, bodeguero\n4. eléctricos y gasfitería\n5. de inmediato\n6. 650 mil", [...todo]);
  assert.deepEqual(d, {
    comuna: "Maipú", anos_experiencia: "3", ultimo_trabajo: "Sodimac, bodeguero",
    productos: "eléctricos y gasfitería", disponibilidad: "de inmediato", sueldo_esperado: "650000",
  });
});

test("respuesta numerada en una sola línea", () => {
  const d = extraerSimple("1) La Florida 2) 5 3) Easy cajero 4) pinturas 5) lunes 6) $700.000", [...todo]);
  assert.equal(d.comuna, "La Florida");
  assert.equal(d.anos_experiencia, "5");
  assert.equal(d.sueldo_esperado, "700000");
});

test("un solo dato pendiente sin números", () => {
  assert.deepEqual(extraerSimple("Espero unos 800.000 líquidos", ["sueldo_esperado"]), { sueldo_esperado: "800000" });
  assert.deepEqual(extraerSimple("Trabajé en Chilemat de vendedor", ["ultimo_trabajo"]), { ultimo_trabajo: "Trabajé en Chilemat de vendedor" });
});

test("chofer: licencia en la pregunta 4", () => {
  const d = extraerSimple("1. Ñuñoa\n2. 6\n3. Metbus\n4. A4 vigente\n5. ya\n6. 900 mil",
    ["comuna", "anos_experiencia", "ultimo_trabajo", "licencia", "disponibilidad", "sueldo_esperado"]);
  assert.equal(d.licencia_clase, "A4");
  assert.equal(d.licencia_vigente, "si");
  assert.equal(d.sueldo_esperado, "900000");
});

test("texto libre con varios datos pendientes no adivina", () => {
  assert.deepEqual(extraerSimple("Hola, sí me interesa", [...todo]), {});
});

test("formatos", () => {
  assert.equal(sueldo("1 millón"), "1000000");
  assert.equal(sueldo("1,2 millones"), "1200000");
  assert.equal(sueldo("650"), undefined);
  assert.equal(anos("sin experiencia"), "0");
  assert.deepEqual(licencia("B, vencida"), { licencia_clase: "B", licencia_vigente: "no" });
});

test("un sí o un hola no se guarda como dato", () => {
  assert.deepEqual(extraerSimple("Sí, por favor 🙏", ["ultimo_trabajo"]), {});
  assert.deepEqual(extraerSimple("Hola buenas tardes", ["comuna"]), {});
  assert.deepEqual(extraerSimple("Maipú", ["comuna"]), { comuna: "Maipú" });
});
