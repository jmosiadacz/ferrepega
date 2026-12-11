// Página donde la ferretería responde si contrató al postulante que le presentamos.
// Llega desde el correo de seguimiento (función seguimiento-contratacion) con ?t=<token>.
// Pedido de JOSE, 11 dic 2026.
(function () {
  "use strict";
  var S = window.SITIO;
  var $ = function (s) { return document.querySelector(s); };
  var FUNCION = S.supabaseUrl + "/functions/v1/respuesta-contratacion";

  // ---------- Tema claro / oscuro (igual que el sitio) ----------
  var raiz = document.documentElement;
  var mq = window.matchMedia("(prefers-color-scheme: dark)");
  function temaActual() {
    var t = raiz.dataset.theme; if (t === "dark") return "oscuro"; if (t === "light") return "claro";
    return t || (mq.matches ? "oscuro" : "claro");
  }
  function pintarTema() {
    var t = temaActual();
    raiz.classList.toggle("es-oscuro", t === "oscuro");
    $("#tema-texto").textContent = t === "oscuro" ? "Claro" : "Oscuro";
    $("#btn-tema").setAttribute("aria-label", t === "oscuro" ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  }
  $("#btn-tema").addEventListener("click", function () {
    var nuevo = temaActual() === "oscuro" ? "claro" : "oscuro";
    raiz.dataset.theme = nuevo;
    try { localStorage.setItem("tema", nuevo); } catch (e) {}
    pintarTema();
  });
  if (mq.addEventListener) mq.addEventListener("change", pintarTema);
  pintarTema();

  function ver(id) {
    ["#c-cargando", "#c-error", "#c-pregunta", "#c-listo"].forEach(function (v) { $(v).hidden = v !== id; });
  }
  function error(texto) { $("#c-error-texto").textContent = texto; ver("#c-error"); }
  function listo(d) {
    if (d.contratado) {
      $("#c-listo-titulo").textContent = "¡Felicitaciones por la contratación!";
      $("#c-listo-texto").textContent = "Gracias por avisarnos. Te escribiremos para coordinar el pago de la comisión.";
    } else {
      $("#c-listo-titulo").textContent = "Gracias por contarnos";
      $("#c-listo-texto").textContent = "Seguimos buscando. Si quieres que te enviemos otros candidatos, escríbenos por WhatsApp.";
    }
    ver("#c-listo");
  }

  var token = new URLSearchParams(location.search).get("t") || "";
  if (!/^[0-9a-f-]{36}$/.test(token)) { error("El enlace está incompleto. Ábrelo de nuevo desde el correo."); return; }

  fetch(FUNCION + "?t=" + encodeURIComponent(token))
    .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { r: r, d: d }; }); })
    .then(function (x) {
      if (!x.r.ok) { error(x.d.error || "No pudimos cargar la consulta."); return; }
      var d = x.d;
      if (d.respondido) { listo(d); return; }
      $("#c-titulo").textContent = "¿Contrataste a " + d.postulante + "?";
      $("#c-sub").textContent = "Te lo presentamos para el cargo de " + d.cargo + (d.ferreteria ? " en " + d.ferreteria : "") + ".";
      ver("#c-pregunta");
    })
    .catch(function () { error("Sin conexión. Inténtalo de nuevo en un rato."); });

  function responder(contratado, sueldo) {
    var msg = $("#c-msg"); msg.classList.remove("es-error"); msg.textContent = "Guardando…";
    $("#c-si").disabled = $("#c-no").disabled = $("#c-confirmar").disabled = true;
    fetch(FUNCION, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t: token, contratado: contratado, sueldo_acordado: sueldo }),
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { r: r, d: d }; }); })
      .then(function (x) {
        if (x.r.ok || x.r.status === 409) { listo(x.r.ok ? x.d : { contratado: x.d.contratado }); return; }
        throw new Error(x.d.error || "No se pudo guardar");
      })
      .catch(function (e) { msg.classList.add("es-error"); msg.textContent = e.message; })
      .then(function () { $("#c-si").disabled = $("#c-no").disabled = $("#c-confirmar").disabled = false; });
  }

  $("#c-si").addEventListener("click", function () { $("#c-campo-sueldo").hidden = false; $("#c-sueldo").focus(); });
  $("#c-no").addEventListener("click", function () { responder(false, null); });
  $("#c-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var n = Number(String($("#c-sueldo").value).replace(/\D/g, ""));
    if (!n || n < 100000 || n > 20000000) {
      var msg = $("#c-msg"); msg.classList.add("es-error");
      msg.textContent = "Escribe el sueldo bruto mensual en pesos, por ejemplo 650.000.";
      $("#c-sueldo").focus(); return;
    }
    responder(true, n);
  });
})();
