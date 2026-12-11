(function () {
  "use strict";
  var S = window.SITIO;
  var $ = function (sel, ctx) { return (ctx || document).querySelector(sel); };
  var $$ = function (sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); };

  // ---------- Textos desde config.js ----------
  function valor(ruta) {
    return ruta.split(".").reduce(function (o, k) { return o == null ? o : o[k]; }, S);
  }
  $$("[data-t]").forEach(function (el) {
    var v = valor(el.getAttribute("data-t"));
    if (typeof v === "string") el.textContent = v;
  });

  function llenarSelect(sel, items) {
    items.forEach(function (it) {
      var o = document.createElement("option");
      o.value = it; o.textContent = it; sel.appendChild(o);
    });
  }
  llenarSelect($("#p-cargo"), S.cargos);
  llenarSelect($("#s-cargo"), S.cargos);
  llenarSelect($("#p-licencia"), S.clasesLicencia);
  // "¿Dónde nos viste?": opciones y, si el enlace trae ?de=canal, la deja elegida.
  llenarSelect($("#p-fuente"), S.fuentes || []);
  try {
    var q = new URLSearchParams(location.search);
    var de = (q.get("de") || q.get("utm_source") || "").toLowerCase();
    var fuenteEnlace = (S.fuentesPorEnlace || {})[de];
    if (fuenteEnlace) $("#p-fuente").value = fuenteEnlace;
  } catch (e) {}
  S.comunas.forEach(function (c) {
    var o = document.createElement("option"); o.value = c; $("#comunas").appendChild(o);
  });
  // Fichas de cargos (portada).
  var cargosReales = S.cargos.filter(function (c) { return c !== "Otro"; });
  cargosReales.forEach(function (c) {
    var li = document.createElement("li");
    var a = document.createElement("a");
    a.href = "#pega"; a.dataset.cargo = c;
    var b = document.createElement("b"); b.textContent = c;
    var sp = document.createElement("span"); sp.textContent = (S.detalleCargos || {})[c] || "";
    var em = document.createElement("em"); em.textContent = "Postular →";
    a.appendChild(b); a.appendChild(sp); a.appendChild(em); li.appendChild(a);
    $("#etiquetas").appendChild(li);
  });
  $$("#etiquetas a").forEach(function (a) {
    a.addEventListener("click", function () {
      var sel = $("#p-cargo"); sel.value = a.dataset.cargo; sel.dispatchEvent(new Event("change"));
    });
  });

  // ---------- Tema claro / oscuro ----------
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

  // ---------- Navegación por vistas ----------
  var vistas = { inicio: 1, pega: 1, personal: 1, gracias: 1 };
  function mostrar() {
    var v = (location.hash || "#inicio").slice(1);
    if (!vistas[v]) v = "inicio";
    if (v === "gracias" && !$("#gracias-texto").textContent) v = "inicio";
    $$(".vista").forEach(function (s) { s.hidden = s.dataset.vista !== v; });
    window.scrollTo({ top: 0, behavior: "instant" });
    var h = $("#v-" + v + " h1");
    if (h && v !== "inicio") { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); }
  }
  window.addEventListener("hashchange", mostrar);
  mostrar();

  // Menú: vuelve a la portada y baja a la sección.
  $$("[data-ir]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var destino = document.getElementById(a.dataset.ir);
      if (location.hash && location.hash !== "#inicio") { location.hash = "#inicio"; }
      setTimeout(function () { destino.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30);
    });
  });

  // ---------- WhatsApp ----------
  var wa = $("#btn-wa");
  if (S.whatsapp) {
    wa.href = "https://wa.me/" + S.whatsapp + "?text=" + encodeURIComponent(S.mensajeWhatsappPostulante);
    $("#pie-wa").href = "https://wa.me/" + S.whatsapp; $("#pie-wa").hidden = false;
  } else {
    wa.setAttribute("aria-disabled", "true");
    wa.removeAttribute("href");
    $("#wa-pendiente").hidden = false;
  }

  // ---------- Campos que dependen del cargo ----------
  var cargo = $("#p-cargo");
  function ajustarCargo() {
    var esChofer = cargo.value === S.cargoConLicencia;
    $("#p-licencia-c").hidden = !esChofer;
    $("#p-productos-c").hidden = esChofer;
    $("#p-cargo-otro-c").hidden = cargo.value !== "Otro";
  }
  cargo.addEventListener("change", ajustarCargo);
  ajustarCargo();

  // Sueldo con separador de miles mientras se escribe.
  $("#p-sueldo").addEventListener("input", function (e) {
    var d = e.target.value.replace(/\D/g, "").slice(0, 9);
    e.target.value = d ? Number(d).toLocaleString("es-CL") : "";
  });

  // ---------- Validación ----------
  function normalizarTelefono(t) {
    var d = String(t).replace(/\D/g, "");
    if (d.indexOf("56") === 0 && d.length === 11) d = d.slice(2);
    if (d.length === 8) d = "9" + d; // celular escrito sin el 9 inicial
    return d.length === 9 ? "+56" + d : null;
  }
  function marcar(el, malo) { el.setAttribute("aria-invalid", malo ? "true" : "false"); }
  function error(form, msg) {
    var p = $(".error", form);
    p.textContent = msg || ""; p.hidden = !msg;
    if (msg) p.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  function requeridosOk(form) {
    var primero = null;
    $$("input[required], select[required], textarea[required]", form).forEach(function (el) {
      if (el.closest("[hidden]") || el.type === "checkbox") return;
      var malo = !String(el.value).trim();
      marcar(el, malo);
      if (malo && !primero) primero = el;
    });
    if (primero) primero.focus();
    return !primero;
  }

  // ---------- Envío a Supabase ----------
  function configurado() { return S.supabaseUrl && S.supabaseAnonKey; }
  function cabeceras(extra) {
    var h = { apikey: S.supabaseAnonKey };
    // Las claves antiguas (JWT) también van como Bearer; las nuevas sb_publishable_ solo en apikey.
    if (S.supabaseAnonKey.indexOf("sb_") !== 0) h.Authorization = "Bearer " + S.supabaseAnonKey;
    for (var k in extra) h[k] = extra[k];
    return h;
  }
  function insertar(tabla, fila) {
    return fetch(S.supabaseUrl + "/rest/v1/" + tabla, {
      method: "POST",
      headers: cabeceras({ "Content-Type": "application/json", Prefer: "return=minimal" }),
      body: JSON.stringify(fila),
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error("insert " + r.status + " " + t); });
    });
  }
  // Si la base todavía no tiene la columna donde_nos_vio (migración sin aplicar), guarda igual sin ese dato.
  function insertarPostulante(fila) {
    return insertar("postulantes", fila).catch(function (e) {
      if (!("donde_nos_vio" in fila) || String(e.message).indexOf("insert 4") !== 0) throw e;
      var sin = {}; for (var k in fila) if (k !== "donde_nos_vio") sin[k] = fila[k];
      return insertar("postulantes", sin);
    });
  }
  function subirPdf(archivo) { return subir("curriculums", "pdf", "application/pdf", archivo); }
  function subir(bucket, ext, tipo, cuerpo) {
    var ruta = new Date().toISOString().slice(0, 7) + "/" + crypto.randomUUID() + "." + ext;
    return fetch(S.supabaseUrl + "/storage/v1/object/" + bucket + "/" + ruta, {
      method: "POST",
      headers: cabeceras({ "Content-Type": tipo, "x-upsert": "false" }),
      body: cuerpo,
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error("upload " + r.status + " " + t); });
      return ruta;
    });
  }
  function gracias(texto) {
    $("#gracias-texto").textContent = texto;
    location.hash = "#gracias";
  }
  function bloquear(form, si, texto) {
    var b = $("button[type=submit]", form);
    if (!b.dataset.txt) b.dataset.txt = b.textContent;
    b.disabled = si; b.textContent = si ? texto : b.dataset.txt;
  }
  function falloGeneral(form, e) {
    console.error(e);
    error(form, "No pudimos enviar el formulario. Revisa tu conexión e inténtalo de nuevo" +
      (S.whatsapp ? ", o escríbenos por WhatsApp." : "."));
  }

  // Postulante
  // ---------- Audio de presentación (opcional, máx. 1 minuto) ----------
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
  function minSeg(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function mostrarAudio(blob, tipo) {
    if (audio.url) URL.revokeObjectURL(audio.url);
    audio = { blob: blob, tipo: tipo, url: blob ? URL.createObjectURL(blob) : "" };
    var prev = $("#audio-prev");
    if (blob) prev.src = audio.url; else { prev.removeAttribute("src"); prev.load(); }
    $("#audio-listo").hidden = !blob;
    $("#audio-ctrl").hidden = !!blob;
  }
  function errorAudio(msg) { error($("#f-postulante"), msg); }
  function grabar() {
    if (grab) { grab.rec.stop(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return errorAudio("Este navegador no deja grabar. Graba una nota de voz con el celular y súbela con «Subir audio».");
    }
    errorAudio("");
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (st) {
      var opc = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].filter(function (t) {
        return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t);
      })[0];
      var rec = new MediaRecorder(st, opc ? { mimeType: opc } : undefined);
      var trozos = [], seg = 0, btn = $("#btn-grabar"), txt = $("#btn-grabar-txt"), reloj = $("#audio-tiempo");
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
      errorAudio("No pudimos usar el micrófono. Revisa el permiso del navegador o sube una nota de voz con «Subir audio».");
    });
  }
  $("#btn-grabar").addEventListener("click", grabar);
  $("#btn-audio-borrar").addEventListener("click", function () { mostrarAudio(null, ""); $("#btn-grabar").focus(); });
  $("#p-audio-arch").addEventListener("change", function () {
    var a = this.files[0]; this.value = "";
    if (!a) return;
    var tipo = tipoArchivo(a);
    if (!tipo) return errorAudio("Ese archivo no es un audio que podamos recibir. Usa .mp3, .m4a, .ogg, .opus o .wav.");
    if (a.size > 5 * 1024 * 1024) return errorAudio("El audio debe pesar 5 MB como máximo.");
    var u = URL.createObjectURL(a), prueba = new Audio();
    function listo(ok) { URL.revokeObjectURL(u); if (ok) { errorAudio(""); mostrarAudio(a, tipo); } }
    prueba.preload = "metadata";
    prueba.onloadedmetadata = function () {
      if (isFinite(prueba.duration) && prueba.duration > MAX_SEG + 5) { listo(false); return errorAudio("El audio dura más de 1 minuto. Graba uno más corto."); }
      listo(true);
    };
    prueba.onerror = function () { listo(true); };
    prueba.src = u;
  });

  $("#f-postulante").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = ev.target;
    error(f, "");
    if (!requeridosOk(f)) return error(f, "Faltan datos. Revisa los campos marcados en rojo.");
    var tel = normalizarTelefono(f.telefono.value);
    marcar(f.telefono, !tel);
    if (!tel) { f.telefono.focus(); return error(f, "El teléfono debe tener 9 dígitos, por ejemplo 9 1234 5678."); }
    var correo = f.correo.value.trim().toLowerCase();
    var correoMalo = correo && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(correo);
    marcar(f.correo, correoMalo);
    if (correoMalo) { $("#p-mas").open = true; f.correo.focus(); return error(f, "Revisa el correo, por ejemplo nombre@correo.cl. Si no tienes, déjalo en blanco."); }
    var esChofer = f.cargo.value === S.cargoConLicencia;
    var vigente = f.querySelector("input[name=licencia_vigente]:checked");
    var comuna = f.comuna.value.trim();
    if (comuna.length === 1) { $("#p-mas").open = true; marcar(f.comuna, true); f.comuna.focus(); return error(f, "Escribe el nombre completo de tu comuna o déjala en blanco."); }
    var anos = f.anos_experiencia.value.trim();
    var anosMalo = anos !== "" && !(/^\d{1,2}$/.test(anos) && Number(anos) <= 60);
    marcar(f.anos_experiencia, anosMalo);
    if (anosMalo) { $("#p-mas").open = true; f.anos_experiencia.focus(); return error(f, "Los años de experiencia van de 0 a 60. Si no sabes, déjalo en blanco."); }
    var archivo = f.cv.files[0];
    if (archivo && (archivo.type !== "application/pdf" || archivo.size > 5 * 1024 * 1024)) {
      $("#p-mas").open = true;
      return error(f, "El currículum debe ser un PDF de 5 MB como máximo.");
    }
    if (grab) return error(f, "Detén la grabación del audio antes de enviar.");
    if (!f.consentimiento.checked) return error(f, "Para postular necesitamos que marques la autorización.");
    if (f.sitio.value) return gracias(S.textos.graciasPostulante); // bot
    if (!configurado()) return error(f, "El formulario todavía no está conectado. Escríbenos por WhatsApp.");

    var fila = {
      nombre: f.nombre.value.trim(),
      telefono: tel,
      correo: correo || null,
      comuna: comuna || null,
      cargo: f.cargo.value === "Otro" && f.cargo_otro.value.trim() ? "Otro: " + f.cargo_otro.value.trim() : f.cargo.value,
      anos_experiencia: anos === "" ? null : Number(anos),
      ultimo_trabajo: f.ultimo_trabajo.value.trim(),
      licencia_clase: esChofer && f.licencia_clase.value ? f.licencia_clase.value : null,
      licencia_vigente: esChofer && vigente ? vigente.value === "si" : null,
      productos: esChofer ? null : f.productos.value.trim() || null,
      disponibilidad: f.disponibilidad.value.trim(),
      sueldo_esperado: Number(f.sueldo_esperado.value.replace(/\D/g, "")) || null,
      consentimiento_texto: S.textos.consentimiento,
    };
    if (f.donde_nos_vio.value) fila.donde_nos_vio = f.donde_nos_vio.value;
    bloquear(f, true, archivo ? "Subiendo currículum…" : "Enviando…");
    (archivo ? subirPdf(archivo) : Promise.resolve(null))
      .then(function (ruta) {
        fila.cv_path = ruta;
        if (!audio.blob) return null;
        bloquear(f, true, "Subiendo audio…");
        return subir("audios", EXT_AUDIO[audio.tipo], audio.tipo, audio.blob);
      })
      .then(function (rutaAudio) { fila.audio_path = rutaAudio; bloquear(f, true, "Enviando…"); return insertarPostulante(fila); })
      .then(function () { f.reset(); $("#p-mas").open = false; mostrarAudio(null, ""); ajustarCargo(); gracias(S.textos.graciasPostulante); })
      .catch(function (e) { falloGeneral(f, e); })
      .then(function () { bloquear(f, false); });
  });

  // Ferretería
  $("#f-ferreteria").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var f = ev.target;
    error(f, "");
    if (!requeridosOk(f)) return error(f, "Faltan datos. Revisa los campos marcados en rojo.");
    var tel = normalizarTelefono(f.telefono.value);
    marcar(f.telefono, !tel);
    if (!tel) { f.telefono.focus(); return error(f, "El teléfono debe tener 9 dígitos, por ejemplo 9 1234 5678."); }
    var correoF = f.correo.value.trim().toLowerCase();
    var correoFMalo = !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(correoF);
    marcar(f.correo, correoFMalo);
    if (correoFMalo) { f.correo.focus(); return error(f, "Revisa el correo, por ejemplo nombre@ferreteria.cl."); }
    if (f.sitio.value) return gracias(S.textos.graciasFerreteria);
    if (!configurado()) return error(f, "El formulario todavía no está conectado.");

    var fila = {
      ferreteria: f.ferreteria.value.trim(),
      contacto: f.contacto.value.trim(),
      telefono: tel,
      comuna: f.comuna.value.trim(),
      cargo: f.cargo.value,
      detalles: f.detalles.value.trim() || null,
      correo: correoF,
    };
    bloquear(f, true, "Enviando…");
    insertar("solicitudes_ferreterias", fila)
      .then(function () { f.reset(); gracias(S.textos.graciasFerreteria); })
      .catch(function (e) { falloGeneral(f, e); })
      .then(function () { bloquear(f, false); });
  });

  // Quita la marca roja apenas la persona corrige el campo.
  $$("input, select, textarea").forEach(function (el) {
    el.addEventListener("input", function () {
      if (el.getAttribute("aria-invalid") === "true" && el.value) marcar(el, false);
      var f = el.form; if (f) { var p = $(".error", f); if (p && !p.hidden && !$("[aria-invalid=true]", f)) error(f, ""); }
    });
  });

  // App instalable: copia sin conexión y botón de instalar donde el navegador lo permite.
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
  var instalar = null, btnInst = $("#btn-instalar");
  window.addEventListener("beforeinstallprompt", function (ev) {
    ev.preventDefault(); instalar = ev; if (btnInst) btnInst.hidden = false;
  });
  if (btnInst) btnInst.addEventListener("click", function () {
    if (!instalar) { var d = $("#faq-app"); if (d) { d.open = true; d.scrollIntoView({ block: "center" }); } return; }
    instalar.prompt();
    instalar.userChoice.then(function () { instalar = null; btnInst.hidden = true; });
  });
  window.addEventListener("appinstalled", function () { if (btnInst) btnInst.hidden = true; });
})();
