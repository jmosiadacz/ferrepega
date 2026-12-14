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
  var pide = false;

  rpc("ficha_pendiente", { p_token: token })
    .then(function (d) {
      if (!d) return mostrar("#cf-invalido");
      falta = d.falta || [];
      pide = !!d.pide_consentimiento;
      if (!falta.length && !pide) { $("#cf-lista-t").textContent = "Tu ficha ya está completa, " + d.nombre; return mostrar("#cf-lista"); }
      $("#cf-titulo").textContent = "Ficha de " + d.nombre;
      $("#cf-intro").textContent = falta.length
        ? "Hola " + d.nombre + ", para mostrar tu postulación a " + String(d.cargo || "").toLowerCase() +
          " a las ferreterías nos faltan " + (falta.length === 1 ? "este dato." : "estos datos.")
        : "Hola " + d.nombre + ", tu ficha está completa. Solo falta que confirmes tu autorización para mostrarla a las ferreterías.";
      f.querySelectorAll("[data-campo]").forEach(function (c) { c.hidden = falta.indexOf(c.dataset.campo) < 0; });
      // Consentimiento vigente (JOSE, 14 dic 2026): se pide a quien postuló con el texto anterior.
      $("#cf-consent").hidden = !pide;
      $("#cf-consent-txt").textContent = d.consentimiento || (S.textos || {}).consentimiento || "";
      f.querySelector(".nota").hidden = !falta.length;
      mostrar("#cf-form");
      var primero = f.querySelector("[data-campo]:not([hidden]) input:not([type=file]), [data-campo]:not([hidden]) select");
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

  // ---------- Audio de presentación y currículum (JOSE, 14 dic 2026) ----------
  // Igual que en el formulario de la portada: grabar aquí (máx. 1 minuto) o subir una nota de voz.
  var MAX_SEG = 60;
  var EXT_AUDIO = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/x-m4a": "m4a", "audio/aac": "aac", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav" };
  var TIPO_POR_EXT = { webm: "audio/webm", ogg: "audio/ogg", opus: "audio/ogg", oga: "audio/ogg", m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac", mp3: "audio/mpeg", wav: "audio/wav" };
  var audio = { blob: null, tipo: "", url: "" };
  var grab = null;
  function tipoBase(t) { return String(t || "").split(";")[0].trim().toLowerCase(); }
  function tipoArchivo(a) {
    var t = tipoBase(a.type);
    if (t === "video/webm") t = "audio/webm";
    if (t === "video/mp4") t = "audio/mp4";
    if (EXT_AUDIO[t]) return t;
    var ext = (a.name.split(".").pop() || "").toLowerCase();
    return TIPO_POR_EXT[ext] || "";
  }
  function minSeg(x) { return Math.floor(x / 60) + ":" + String(x % 60).padStart(2, "0"); }
  function mostrarAudio(blob, tipo) {
    if (audio.url) URL.revokeObjectURL(audio.url);
    audio = { blob: blob, tipo: tipo, url: blob ? URL.createObjectURL(blob) : "" };
    var prev = $("#cf-audio-prev");
    if (blob) prev.src = audio.url; else { prev.removeAttribute("src"); prev.load(); }
    $("#cf-audio-listo").hidden = !blob;
    $("#cf-audio-ctrl").hidden = !!blob;
  }
  function grabar() {
    if (grab) { grab.rec.stop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return error("Este navegador no deja grabar. Graba una nota de voz con el celular y súbela con «Subir audio».");
    }
    error("");
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
      var opc = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].filter(function (t) {
        return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t);
      })[0];
      var rec = new MediaRecorder(st, opc ? { mimeType: opc } : undefined);
      var trozos = [], seg = 0, btn = $("#cf-grabar"), txt = $("#cf-grabar-txt"), reloj = $("#cf-audio-tiempo");
      grab = { rec: rec };
      rec.ondataavailable = function (e) { if (e.data && e.data.size) trozos.push(e.data); };
      rec.onstop = function () {
        clearInterval(grab.t); grab = null;
        st.getTracks().forEach(function (t) { t.stop(); });
        btn.classList.remove("grabando"); txt.textContent = "Grabar audio"; reloj.hidden = true;
        var tipo = tipoBase(rec.mimeType || opc || "audio/webm");
        if (tipo === "video/webm") tipo = "audio/webm";
        if (tipo === "video/mp4") tipo = "audio/mp4";
        if (!EXT_AUDIO[tipo]) tipo = "audio/webm";
        if (trozos.length && seg >= 1) mostrarAudio(new Blob(trozos, { type: tipo }), tipo);
      };
      rec.start(1000);
      btn.classList.add("grabando"); txt.textContent = "Detener"; reloj.hidden = false; reloj.textContent = "0:00 / 1:00";
      grab.t = setInterval(function () {
        seg++; reloj.textContent = minSeg(seg) + " / 1:00";
        if (seg >= MAX_SEG) rec.stop();
      }, 1000);
    }).catch(function () {
      error("No pudimos usar el micrófono. Revisa el permiso del navegador o sube una nota de voz con «Subir audio».");
    });
  }
  $("#cf-grabar").addEventListener("click", grabar);
  $("#cf-audio-borrar").addEventListener("click", function () { mostrarAudio(null, ""); $("#cf-grabar").focus(); });
  $("#cf-audio-arch").addEventListener("change", function () {
    var a = this.files[0]; this.value = "";
    if (!a) return;
    var tipo = tipoArchivo(a);
    if (!tipo) return error("Ese archivo no es un audio que podamos recibir. Usa .mp3, .m4a, .ogg, .opus o .wav.");
    if (a.size > 5 * 1024 * 1024) return error("El audio debe pesar 5 MB como máximo.");
    var u = URL.createObjectURL(a), prueba = new Audio();
    function listo(ok) { URL.revokeObjectURL(u); if (ok) { error(""); mostrarAudio(a, tipo); } }
    prueba.preload = "metadata";
    prueba.onloadedmetadata = function () {
      if (isFinite(prueba.duration) && prueba.duration > MAX_SEG + 5) { listo(false); return error("El audio dura más de 1 minuto. Graba uno más corto."); }
      listo(true);
    };
    prueba.onerror = function () { listo(true); };
    prueba.src = u;
  });
  function subir(bucket, ext, tipo, cuerpo) {
    var ruta = new Date().toISOString().slice(0, 7) + "/" + crypto.randomUUID() + "." + ext;
    return fetch(S.supabaseUrl + "/storage/v1/object/" + bucket + "/" + ruta, {
      method: "POST",
      headers: { apikey: S.supabaseAnonKey, Authorization: "Bearer " + S.supabaseAnonKey, "Content-Type": tipo, "x-upsert": "false" },
      body: cuerpo,
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error("upload " + r.status + " " + t); });
      return ruta;
    });
  }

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

    var cv = falta.indexOf("cv") >= 0 ? f.cv.files[0] : null;
    if (cv && (cv.type !== "application/pdf" || cv.size > 5 * 1024 * 1024)) return error("El currículum debe ser un PDF de 5 MB como máximo.");
    if (grab) return error("Detén la grabación del audio antes de guardar.");
    var conAudio = falta.indexOf("audio") >= 0 && audio.blob;

    if (pide && !f.consentimiento.checked) { f.consentimiento.focus(); return error("Para guardar necesitamos que marques la autorización."); }
    if (pide) datos.consentimiento = "si";
    if (falta.length && !Object.keys(datos).filter(function (k) { return k !== "consentimiento"; }).length && !cv && !conAudio) {
      return error("Responde al menos una pregunta antes de guardar.");
    }

    var boton = f.querySelector("button[type=submit]");
    boton.disabled = true; boton.textContent = cv || conAudio ? "Subiendo archivos…" : "Guardando…";
    (cv ? subir("curriculums", "pdf", "application/pdf", cv) : Promise.resolve(null))
      .then(function (ruta) {
        if (ruta) datos.cv_path = ruta;
        return conAudio ? subir("audios", EXT_AUDIO[audio.tipo], audio.tipo, audio.blob) : null;
      })
      .then(function (ruta) {
        if (ruta) datos.audio_path = ruta;
        boton.textContent = "Guardando…";
        return rpc("completar_ficha", { p_token: token, p_datos: datos });
      })
      .then(function () { mostrar("#cf-gracias"); })
      .catch(function (e) {
        error(e.status === 404 || /no válido/.test(e.message) ? "Este enlace ya no está vigente. Escríbenos por WhatsApp." : "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
      })
      .then(function () { boton.disabled = false; boton.textContent = "Guardar mis datos"; });
  });
});
