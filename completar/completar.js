// Completar la ficha desde el enlace personal: https://ferrepega.cl/completar/#<token>
// Muestra solo las preguntas que faltan y las guarda en la misma postulación
// (funciones ficha_pendiente y completar_ficha de Supabase). Pedido de JOSE, 12 dic 2026.

// Tema guardado (el mismo de la portada) antes de pintar.
(function () {
  try {
    var t = localStorage.getItem("tema");
    if (t === "claro" || t === "oscuro") document.documentElement.dataset.theme = t;
  } catch (e) {}
})();

document.addEventListener("DOMContentLoaded", function () {
  var S = window.SITIO || {};
  var $ = function (s) { return document.querySelector(s); };
  var token = (location.hash || "").replace(/^#/, "").trim().toLowerCase();
  var tokenOk = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(token);

  // ---------- Tema claro / oscuro ----------
  var bTema = $("#cf-tema");
  function oscuroAhora() {
    var t = document.documentElement.dataset.theme;
    if (t === "oscuro") return true;
    if (t === "claro") return false;
    return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function pintarTema() {
    var o = oscuroAhora();
    bTema.textContent = o ? "Tema claro" : "Tema oscuro";
    bTema.setAttribute("aria-label", o ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  }
  bTema.addEventListener("click", function () {
    var nuevo = oscuroAhora() ? "claro" : "oscuro";
    document.documentElement.dataset.theme = nuevo;
    try { localStorage.setItem("tema", nuevo); } catch (e) {}
    pintarTema();
  });
  pintarTema();

  // ---------- WhatsApp de ayuda ----------
  var wa = S.whatsapp ? "https://wa.me/" + S.whatsapp + "?text=" + encodeURIComponent("Hola, tengo un problema con el enlace para completar mi ficha.") : "/";
  $("#cf-wa-1").href = wa;

  function mostrar(id) {
    ["#cf-cargando", "#cf-invalido", "#cf-lista", "#cf-form", "#cf-gracias"].forEach(function (s) { $(s).hidden = s !== id; });
    window.scrollTo(0, 0);
  }
  function rpc(fn, cuerpo) {
    return fetch(S.supabaseUrl + "/rest/v1/rpc/" + fn, {
      method: "POST",
      headers: { apikey: S.supabaseAnonKey, Authorization: "Bearer " + S.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { var e = new Error(t); e.status = r.status; throw e; });
      return r.json();
    });
  }

  if (!tokenOk || !S.supabaseUrl) { mostrar("#cf-invalido"); return; }

  // Opciones de comuna y licencia desde config.js
  (S.comunas || []).forEach(function (c) { var o = document.createElement("option"); o.value = c; $("#cf-comunas").appendChild(o); });
  (S.clasesLicencia || []).forEach(function (c) { var o = document.createElement("option"); o.value = c; o.textContent = c; $("#cf-licencia").appendChild(o); });

  var f = $("#cf-form");
  var falta = [];

  rpc("ficha_pendiente", { p_token: token })
    .then(function (d) {
      if (!d) return mostrar("#cf-invalido");
      falta = d.falta || [];
      if (!falta.length) { $("#cf-lista-t").textContent = "Tu ficha ya está completa, " + d.nombre; return mostrar("#cf-lista"); }
      $("#cf-titulo").textContent = "Ficha de " + d.nombre;
      $("#cf-intro").textContent = "Hola " + d.nombre + ", para mostrar tu postulación a " + String(d.cargo || "").toLowerCase() +
        " a las ferreterías nos faltan " + (falta.length === 1 ? "este dato." : "estos datos.");
      f.querySelectorAll("[data-campo]").forEach(function (c) { c.hidden = falta.indexOf(c.dataset.campo) < 0; });
      mostrar("#cf-form");
      var primero = f.querySelector("[data-campo]:not([hidden]) input, [data-campo]:not([hidden]) select");
      if (primero) primero.focus();
    })
    .catch(function () { mostrar("#cf-invalido"); });

  function error(t) { var p = f.querySelector(".error"); p.textContent = t; p.hidden = !t; }
  function marcar(input, malo) { input.classList.toggle("invalido", !!malo); input.setAttribute("aria-invalid", malo ? "true" : "false"); }

  // Sueldo con puntos de miles mientras se escribe
  f.sueldo_esperado.addEventListener("input", function () {
    var n = this.value.replace(/\D/g, "");
    this.value = n ? Number(n).toLocaleString("es-CL") : "";
  });

  f.addEventListener("submit", function (ev) {
    ev.preventDefault();
    error("");
    var datos = {};
    var anos = f.anos_experiencia.value.trim();
    var anosMalo = anos !== "" && !(/^\d{1,2}$/.test(anos) && Number(anos) <= 60);
    marcar(f.anos_experiencia, anosMalo);
    if (anosMalo) { f.anos_experiencia.focus(); return error("Los años de experiencia van de 0 a 60."); }
    var sueldo = f.sueldo_esperado.value.replace(/\D/g, "");
    var sueldoMalo = sueldo !== "" && (Number(sueldo) < 100000 || Number(sueldo) > 20000000);
    marcar(f.sueldo_esperado, sueldoMalo);
    if (sueldoMalo) { f.sueldo_esperado.focus(); return error("Escribe el sueldo líquido completo, por ejemplo 650.000."); }
    var comuna = f.comuna.value.trim();
    if (comuna.length === 1) { marcar(f.comuna, true); f.comuna.focus(); return error("Escribe el nombre completo de tu comuna."); }
    var vigente = f.querySelector("input[name=licencia_vigente]:checked");

    if (falta.indexOf("comuna") >= 0 && comuna) datos.comuna = comuna;
    if (falta.indexOf("anos_experiencia") >= 0 && anos) datos.anos_experiencia = anos;
    if (falta.indexOf("ultimo_trabajo") >= 0 && f.ultimo_trabajo.value.trim()) datos.ultimo_trabajo = f.ultimo_trabajo.value.trim();
    if (falta.indexOf("licencia") >= 0) {
      if (f.licencia_clase.value) datos.licencia_clase = f.licencia_clase.value;
      if (vigente) datos.licencia_vigente = vigente.value;
    }
    if (falta.indexOf("productos") >= 0 && f.productos.value.trim()) datos.productos = f.productos.value.trim();
    if (falta.indexOf("disponibilidad") >= 0 && f.disponibilidad.value.trim()) datos.disponibilidad = f.disponibilidad.value.trim();
    if (falta.indexOf("sueldo_esperado") >= 0 && sueldo) datos.sueldo_esperado = sueldo;

    if (!Object.keys(datos).length) return error("Responde al menos una pregunta antes de guardar.");

    var boton = f.querySelector("button[type=submit]");
    boton.disabled = true; boton.textContent = "Guardando…";
    rpc("completar_ficha", { p_token: token, p_datos: datos })
      .then(function () { mostrar("#cf-gracias"); })
      .catch(function (e) {
        error(e.status === 404 || /no válido/.test(e.message) ? "Este enlace ya no está vigente. Escríbenos por WhatsApp." : "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
      })
      .then(function () { boton.disabled = false; boton.textContent = "Guardar mis datos"; });
  });
});
