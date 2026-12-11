// Panel privado de Ferrepega: entra con un enlace por correo (Supabase Auth)
// y lee o edita postulaciones y solicitudes. Los permisos los pone la base:
// solo los correos de public.administradores ven y editan algo.
(function () {
  "use strict";
  var S = window.SITIO;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var CLAVE_SESION = "fp-panel-sesion";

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

  // ---------- Vistas y avisos ----------
  function ver(id) {
    ["#v-cargando", "#v-entrar", "#v-sinpermiso", "#v-panel"].forEach(function (v) { $(v).hidden = v !== id; });
  }
  var tToast;
  function toast(texto, error) {
    var t = $("#toast");
    t.textContent = texto; t.classList.toggle("es-error", !!error); t.hidden = false;
    clearTimeout(tToast); tToast = setTimeout(function () { t.hidden = true; }, error ? 6000 : 2500);
  }

  // ---------- Sesión ----------
  var sesion = null;
  function leerSesion() { try { return JSON.parse(localStorage.getItem(CLAVE_SESION)); } catch (e) { return null; } }
  function guardarSesion(s) {
    sesion = s;
    try { if (s) localStorage.setItem(CLAVE_SESION, JSON.stringify(s)); else localStorage.removeItem(CLAVE_SESION); } catch (e) {}
  }
  function desdeRespuesta(d) {
    return {
      access_token: d.access_token, refresh_token: d.refresh_token,
      expira: Date.now() + (Number(d.expires_in) || 3600) * 1000,
      email: d.user && d.user.email,
    };
  }
  function correoDelToken(tok) {
    try {
      var p = tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(escape(atob(p)))).email || "";
    } catch (e) { return ""; }
  }

  // Al volver desde el enlace del correo, Supabase deja los datos en el #fragmento.
  function leerRetorno() {
    if (!location.hash || location.hash.length < 2) return null;
    var p = new URLSearchParams(location.hash.slice(1));
    if (!p.get("access_token") && !p.get("error")) return null;
    history.replaceState(null, "", location.pathname + location.search);
    if (p.get("error")) return { error: p.get("error_description") || p.get("error") };
    return {
      access_token: p.get("access_token"), refresh_token: p.get("refresh_token"),
      expira: Date.now() + (Number(p.get("expires_in")) || 3600) * 1000,
      email: correoDelToken(p.get("access_token")),
    };
  }

  function auth(ruta, cuerpo) {
    return fetch(S.supabaseUrl + "/auth/v1/" + ruta, {
      method: "POST",
      headers: { apikey: S.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo || {}),
    });
  }
  function renovar() {
    if (!sesion || !sesion.refresh_token) return Promise.reject(new Error("sin sesión"));
    return auth("token?grant_type=refresh_token", { refresh_token: sesion.refresh_token })
      .then(function (r) { if (!r.ok) throw new Error("renovar " + r.status); return r.json(); })
      .then(function (d) { guardarSesion(desdeRespuesta(d)); });
  }
  function tokenVigente() {
    if (!sesion) return Promise.reject(new Error("sin sesión"));
    if (Date.now() < sesion.expira - 60000) return Promise.resolve(sesion.access_token);
    return renovar().then(function () { return sesion.access_token; });
  }

  // Llamada a la base con la sesión del administrador.
  function api(ruta, opciones) {
    opciones = opciones || {};
    return tokenVigente().then(function (tok) {
      var h = { apikey: S.supabaseAnonKey, Authorization: "Bearer " + tok };
      if (opciones.body) h["Content-Type"] = "application/json";
      if (opciones.prefer) h.Prefer = opciones.prefer;
      return fetch(S.supabaseUrl + ruta, { method: opciones.method || "GET", headers: h, body: opciones.body ? JSON.stringify(opciones.body) : undefined });
    }).then(function (r) {
      if (r.status === 401) { salir(true); throw new Error("La sesión venció. Entra de nuevo."); }
      if (!r.ok) return r.text().then(function (t) { throw new Error(r.status + " " + t); });
      return r.status === 204 ? null : r.json();
    });
  }

  function salir(silencioso) {
    if (sesion && !silencioso) {
      tokenVigente().then(function (tok) {
        fetch(S.supabaseUrl + "/auth/v1/logout", { method: "POST", headers: { apikey: S.supabaseAnonKey, Authorization: "Bearer " + tok } });
      }).catch(function () {});
    }
    guardarSesion(null);
    datos = { post: [], sol: [] };
    $("#post-lista").textContent = ""; $("#sol-lista").textContent = "";
    ver("#v-entrar");
  }
  $$("[data-salir]").forEach(function (b) { b.addEventListener("click", function () { salir(false); }); });

  // ---------- Entrar con correo y contraseña ----------
  function avisar(m, texto, error) { m.classList.toggle("es-error", !!error); m.textContent = texto; }
  function correoValido(c) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c); }
  $("#f-entrar").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var correo = $("#e-correo").value.trim().toLowerCase(), clave = $("#e-clave").value;
    var msg = $("#entrar-msg");
    if (!correoValido(correo)) return avisar(msg, "Escribe un correo válido.", true);
    if (!clave) return avisar(msg, "Escribe tu contraseña.", true);
    var b = $("#f-entrar button[type=submit]"); b.disabled = true; avisar(msg, "Entrando…");
    try { localStorage.setItem("fp-panel-correo", correo); } catch (e) {}
    auth("token?grant_type=password", { email: correo, password: clave })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (r.ok) { $("#e-clave").value = ""; avisar(msg, ""); guardarSesion(desdeRespuesta(d)); return entrarAlPanel(); }
          if (r.status === 429) return avisar(msg, "Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.", true);
          if (r.status === 400) return avisar(msg, "Correo o contraseña incorrectos. Si nunca creaste contraseña, pide el enlace por correo.", true);
          avisar(msg, "No pudimos entrar (" + (d.msg || d.error_description || r.status) + ").", true);
        });
      })
      .catch(function () { avisar(msg, "Sin conexión. Inténtalo de nuevo.", true); })
      .then(function () { b.disabled = false; });
  });

  // Respaldo: enlace de un solo uso al correo (sirve para crear o recuperar la contraseña).
  $("#btn-enlace").addEventListener("click", function () {
    var correo = $("#e-correo").value.trim().toLowerCase(), msg = $("#entrar-msg"), b = this;
    if (!correoValido(correo)) { $("#e-correo").focus(); return avisar(msg, "Escribe tu correo arriba y vuelve a tocar el enlace.", true); }
    b.disabled = true; avisar(msg, "Enviando…");
    try { localStorage.setItem("fp-panel-correo", correo); } catch (e) {}
    var vuelta = location.origin + location.pathname;
    auth("otp?redirect_to=" + encodeURIComponent(vuelta), { email: correo, create_user: false })
      .then(function (r) {
        if (r.ok) return avisar(msg, "Listo. Revisa tu correo y abre el enlace desde este mismo equipo. Al entrar podrás crear tu contraseña.");
        if (r.status === 429) return avisar(msg, "Pediste varios enlaces seguidos. Espera unos minutos y vuelve a intentar.", true);
        if (r.status === 422 || r.status === 400) return avisar(msg, "Ese correo no tiene acceso al panel.", true);
        avisar(msg, "No pudimos enviar el enlace (" + r.status + ").", true);
      })
      .catch(function () { avisar(msg, "Sin conexión. Inténtalo de nuevo.", true); })
      .then(function () { b.disabled = false; });
  });

  // ---------- Crear o cambiar la contraseña ----------
  function abrirClave(primeraVez) {
    var f = $("#f-clave");
    $("#clave-titulo").textContent = primeraVez ? "Crea tu contraseña" : "Cambiar contraseña";
    avisar($("#clave-msg"), primeraVez ? "Así la próxima vez entras con correo y contraseña, sin esperar el enlace." : "");
    $("#c-nueva").value = ""; $("#c-repite").value = "";
    f.hidden = false; $("#c-nueva").focus();
  }
  function cerrarClave() { $("#f-clave").hidden = true; }
  $("#btn-clave").addEventListener("click", function () { if ($("#f-clave").hidden) abrirClave(false); else cerrarClave(); });
  $("#btn-clave-cerrar").addEventListener("click", cerrarClave);
  $("#f-clave").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var n = $("#c-nueva").value, r2 = $("#c-repite").value, msg = $("#clave-msg");
    if (n.length < 10 || !/[a-zA-ZñÑ]/.test(n) || !/[0-9]/.test(n)) return avisar(msg, "Usa al menos 10 caracteres, con letras y números.", true);
    if (n !== r2) return avisar(msg, "Las dos contraseñas no coinciden.", true);
    var b = $("#f-clave button[type=submit]"); b.disabled = true; avisar(msg, "Guardando…");
    tokenVigente().then(function (tok) {
      return fetch(S.supabaseUrl + "/auth/v1/user", {
        method: "PUT",
        headers: { apikey: S.supabaseAnonKey, Authorization: "Bearer " + tok, "Content-Type": "application/json" },
        body: JSON.stringify({ password: n }),
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (r.ok) { cerrarClave(); toast("Contraseña guardada. La próxima vez entra con tu correo y esta contraseña."); return; }
        var t = d.msg || d.error_description || d.message || "", c = d.error_code || "";
        if (c === "same_password" || /same|different/i.test(t)) return avisar(msg, "Esa ya es tu contraseña actual. Elige otra.", true);
        if (c === "weak_password" || /weak|short|characters/i.test(t)) return avisar(msg, "Contraseña muy débil. Usa al menos 10 caracteres, con letras y números.", true);
        avisar(msg, "No se pudo guardar (" + (t || r.status) + ").", true);
      });
    }).catch(function (e) { avisar(msg, e.message, true); })
      .then(function () { b.disabled = false; });
  });

  // ---------- Datos ----------
  var ESTADOS_POST = [
    ["nuevo", "Nuevo"], ["contactado", "Contactado"], ["presentado", "Enviado a ferretería"],
    ["contratado", "Contratado"], ["descartado", "Descartado"],
  ];
  var ESTADOS_SOL = [
    ["nueva", "Nueva"], ["contactada", "Contactada"], ["con_candidatos", "Con candidatos"],
    ["cerrada", "Cerrada"], ["descartada", "Descartada"],
  ];
  var datos = { post: [], sol: [], envios: {} };
  var filtro = { post: { estado: "", cargo: "", comuna: "", texto: "" }, sol: { estado: "" } };

  function cargar() {
    return Promise.all([
      api("/rest/v1/postulantes?select=*&order=creado.desc&limit=2000"),
      api("/rest/v1/solicitudes_ferreterias?select=*&order=creado.desc&limit=1000"),
      // Historial de envíos a ferreterías (JOSE, 11 dic 2026). Si la tabla aún
      // no existe, el panel sigue funcionando sin historial.
      api("/rest/v1/envios_postulantes?select=*&order=creado.desc&limit=5000").catch(function () { return null; }),
    ]).then(function (r) {
      datos.post = r[0] || []; datos.sol = r[1] || [];
      datos.envios = {};
      (r[2] || []).forEach(function (e) { (datos.envios[e.postulante_id] = datos.envios[e.postulante_id] || []).push(e); });
      llenarFiltros(); pintar();
    });
  }
  function enviosDe(p) { return datos.envios[p.id] || []; }
  $("#btn-recargar").addEventListener("click", function () {
    cargar().then(function () { toast("Actualizado"); }).catch(function (e) { toast(e.message, true); });
  });

  // ---------- Utilidades de formato ----------
  function fecha(iso) {
    var d = new Date(iso);
    return d.toLocaleDateString("es-CL", { day: "numeric", month: "short" }) + " " +
      d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  }
  function telVisible(t) { var n = String(t || "").replace(/^\+56/, ""); return "+56 " + n.slice(0, 1) + " " + n.slice(1, 5) + " " + n.slice(5); }
  function waLink(tel, texto) { return "https://wa.me/" + String(tel).replace(/\D/g, "") + "?text=" + encodeURIComponent(texto); }
  function pesos(n) { return n == null ? "" : "$" + Number(n).toLocaleString("es-CL"); }
  function el(tag, props, hijos) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === "texto") e.textContent = props[k];
      else if (k === "clase") e.className = props[k];
      else if (k.indexOf("on") === 0) e.addEventListener(k.slice(2), props[k]);
      else if (props[k] != null) e.setAttribute(k, props[k]);
    });
    (hijos || []).forEach(function (h) { if (h) e.appendChild(typeof h === "string" ? document.createTextNode(h) : h); });
    return e;
  }
  function normal(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }

  // ---------- Filtros ----------
  function llenarSelect(sel, valores, todos) {
    var actual = sel.value;
    sel.textContent = "";
    sel.appendChild(el("option", { value: "", texto: todos }));
    valores.forEach(function (v) { sel.appendChild(el("option", { value: v, texto: v })); });
    sel.value = valores.indexOf(actual) >= 0 ? actual : "";
  }
  function unicos(lista, campo) {
    var m = {}; lista.forEach(function (x) { if (x[campo]) m[x[campo]] = 1; });
    return Object.keys(m).sort(function (a, b) { return a.localeCompare(b, "es"); });
  }
  function llenarFiltros() {
    var cargos = unicos(datos.post, "cargo");
    (S.cargos || []).forEach(function (c) { if (c !== "Otro" && cargos.indexOf(c) < 0) cargos.push(c); });
    cargos.sort(function (a, b) { return a.localeCompare(b, "es"); });
    llenarSelect($("#fp-cargo"), cargos, "Todos");
    llenarSelect($("#fp-comuna"), unicos(datos.post, "comuna"), "Todas");
    $("#fp-cargo").value = filtro.post.cargo; $("#fp-comuna").value = filtro.post.comuna;
  }
  $("#fp-cargo").addEventListener("change", function () { filtro.post.cargo = this.value; quitarCruce(); pintarPost(); });
  $("#fp-comuna").addEventListener("change", function () { filtro.post.comuna = this.value; quitarCruce(); pintarPost(); });
  $("#fp-buscar").addEventListener("input", function () { filtro.post.texto = normal(this.value); pintarPost(); });

  function botonesEstado(cont, estados, lista, f, repintar) {
    cont.textContent = "";
    var cuenta = {}; lista.forEach(function (x) { cuenta[x.estado] = (cuenta[x.estado] || 0) + 1; });
    [["", "Todos"]].concat(estados).forEach(function (e) {
      var n = e[0] ? (cuenta[e[0]] || 0) : lista.length;
      cont.appendChild(el("button", {
        type: "button", "aria-pressed": String(f.estado === e[0]),
        onclick: function () { f.estado = e[0]; repintar(); },
      }, [e[1], el("b", { texto: String(n) })]));
    });
  }

  // ---------- Cruce: postulantes para una solicitud ----------
  var cruce = null;
  function mostrarCruce(sol) {
    cruce = sol;
    filtro.post = { estado: "", cargo: sol.cargo, comuna: "", texto: "" };
    $("#fp-buscar").value = "";
    llenarFiltros();
    $("#post-cruce-texto").textContent = "Postulantes para " + sol.ferreteria + ": " + sol.cargo + " (pedido en " + sol.comuna + ").";
    $("#post-cruce").hidden = false;
    pestana("post");
    pintarPost();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function quitarCruce() { cruce = null; $("#post-cruce").hidden = true; }
  $("#btn-quitar-cruce").addEventListener("click", function () {
    quitarCruce(); filtro.post.cargo = ""; $("#fp-cargo").value = ""; pintarPost();
  });

  // ---------- Guardar cambios ----------
  function guardar(tabla, fila, cambios, tarjeta) {
    return api("/rest/v1/" + tabla + "?id=eq." + encodeURIComponent(fila.id), { method: "PATCH", body: cambios, prefer: "return=minimal" })
      .then(function () {
        Object.keys(cambios).forEach(function (k) { fila[k] = cambios[k]; });
        if (cambios.estado && tarjeta) tarjeta.dataset.estado = cambios.estado;
        toast("Guardado");
        if (cambios.estado) { if (tabla === "postulantes") pintarEstadosPost(); else pintarEstadosSol(); }
      })
      .catch(function (e) { toast("No se guardó: " + e.message, true); throw e; });
  }
  function selectorEstado(estados, fila, tabla, tarjeta) {
    var s = el("select", { clase: "pn-estado-sel", "aria-label": "Estado" });
    estados.forEach(function (e) { s.appendChild(el("option", { value: e[0], texto: e[1] })); });
    s.value = fila.estado;
    s.addEventListener("change", function () {
      var antes = fila.estado, nuevo = s.value;
      guardar(tabla, fila, { estado: nuevo }, tarjeta).catch(function () { s.value = antes; });
    });
    return s;
  }
  function cajaNotas(fila, tabla, idBase) {
    var id = idBase + fila.id;
    var t = el("textarea", { id: id, maxlength: "2000", placeholder: "Ej.: llamé el martes, prefiere turno de mañana" });
    t.value = fila.notas || "";
    t.addEventListener("blur", function () {
      var v = t.value.trim() || null;
      if (v !== (fila.notas || null)) guardar(tabla, fila, { notas: v }).catch(function () {});
    });
    return el("div", { clase: "campo pn-notas" }, [el("label", { for: id, texto: "Notas" }), t]);
  }

  // ---------- CV ----------
  function abrirCv(ruta, boton) {
    boton.disabled = true;
    // Se abre la pestaña antes de pedir el enlace, para que el navegador no la bloquee.
    var w = window.open("", "_blank");
    api("/storage/v1/object/sign/curriculums/" + ruta, { method: "POST", body: { expiresIn: 300 } })
      .then(function (d) {
        var url = S.supabaseUrl + "/storage/v1" + d.signedURL;
        if (w) w.location = url; else location.href = url;
      })
      .catch(function (e) { if (w) w.close(); toast("No se pudo abrir el CV: " + e.message, true); })
      .then(function () { boton.disabled = false; });
  }

  function escucharAudio(ruta, boton, fila) {
    var ya = fila.nextElementSibling;
    if (ya && ya.tagName === "AUDIO") { ya.play().catch(function () {}); return; }
    boton.disabled = true;
    api("/storage/v1/object/sign/audios/" + ruta, { method: "POST", body: { expiresIn: 900 } })
      .then(function (d) {
        var a = el("audio", { clase: "pn-audio", controls: "", preload: "auto" });
        a.src = S.supabaseUrl + "/storage/v1" + d.signedURL;
        fila.insertAdjacentElement("afterend", a);
        a.play().catch(function () {});
      })
      .catch(function (e) { toast("No se pudo cargar el audio: " + e.message, true); })
      .then(function () { boton.disabled = false; });
  }

  // ---------- Reenviar la ficha de un postulante ----------
  // "Enviar a": por correo con CV y audio adjuntos (función enviar-ficha) o
  // por WhatsApp con un texto simple. Pedido de JOSE, 11 dic 2026.
  var TIPOS_AUDIO = { webm: "audio/webm", ogg: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac", mp3: "audio/mpeg", wav: "audio/wav" };
  function enlaceFirmado(bucket, ruta) {
    return api("/storage/v1/object/sign/" + bucket + "/" + ruta, { method: "POST", body: { expiresIn: 600 } })
      .then(function (d) { return S.supabaseUrl + "/storage/v1" + d.signedURL; });
  }
  function nombreArchivo(p, ext) {
    return ("audio-" + normal(p.nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "." + ext);
  }
  // Texto simple para WhatsApp (JOSE, 11 dic 2026): nombre, cargo y contactos.
  function textoWhatsApp(p) {
    var l = ["Postulante Ferrepega", "Nombre: " + p.nombre, "Cargo: " + p.cargo, "Teléfono: " + telVisible(p.telefono)];
    if (p.correo) l.push("Correo: " + p.correo);
    return l.join("\n");
  }
  function armarReenvio(p, caja) {
    var uid = "rv-" + p.id;
    var aviso = el("p", { clase: "pn-reenviar-ayuda" });
    var chk = el("input", { type: "checkbox", id: uid + "-c" });
    var mail = el("input", { id: uid + "-m", type: "email", inputmode: "email", placeholder: "nombre@ferreteria.cl", autocomplete: "email" });
    var ferr = el("input", { id: uid + "-f", maxlength: "120", placeholder: "Ej.: Ferretería El Metro" });
    var selSol = el("select", { id: uid + "-s" });
    // Primero las solicitudes del mismo cargo y abiertas.
    var sols = datos.sol.filter(function (x) { return x.estado !== "cerrada" && x.estado !== "descartada"; })
      .sort(function (a, b) { return (b.cargo === p.cargo) - (a.cargo === p.cargo) || (a.creado < b.creado ? 1 : -1); });
    selSol.appendChild(el("option", { value: "", texto: sols.length ? "Elige la ferretería que pidió personal" : "No hay solicitudes abiertas" }));
    sols.forEach(function (x) { selSol.appendChild(el("option", { value: x.id, texto: x.ferreteria + " · " + x.cargo + " · " + x.comuna })); });
    selSol.appendChild(el("option", { value: "otra", texto: "Otra ferretería (escribir a mano)" }));
    var campoFerr = el("div", { clase: "campo", hidden: "" }, [el("label", { for: ferr.id, texto: "Nombre de la ferretería" }), ferr]);
    selSol.addEventListener("change", function () {
      var x = sols.filter(function (y) { return y.id === selSol.value; })[0];
      campoFerr.hidden = selSol.value !== "otra";
      if (x) mail.value = x.correo || "";
      if (x && !x.correo) { msgCorreo.classList.add("es-error"); msgCorreo.textContent = x.ferreteria + " no dejó correo. Escríbelo a mano."; }
      else { msgCorreo.classList.remove("es-error"); msgCorreo.textContent = ""; }
    });
    var nota = el("textarea", { id: uid + "-n", rows: "2", maxlength: "1000", placeholder: "Ej.: Tiene licencia A4 y vive a 10 minutos del local." });
    var bEnviar = el("button", { type: "button", clase: "pn-boton es-principal", texto: "Enviar presentación" });
    var msgCorreo = el("p", { clase: "pn-reenviar-ayuda", role: "status", "aria-live": "polite" });
    var tel = el("input", { id: uid + "-t", type: "tel", inputmode: "tel", placeholder: "9 1234 5678", autocomplete: "off" });
    var bWa = el("a", { clase: "pn-boton es-wa", target: "_blank", rel: "noopener", texto: "Enviar por WhatsApp" });
    var bCopiar = el("button", { type: "button", clase: "pn-boton", texto: "Copiar texto" });
    var acciones = el("div", { clase: "pn-botones" }, [bWa, bCopiar]);
    var bAudio = null, bBajar = null, archivo = null;
    if (p.audio_path) {
      bAudio = el("button", { type: "button", clase: "pn-boton", texto: "Compartir archivo de audio", disabled: "" });
      bBajar = el("a", { clase: "pn-boton", texto: "Descargar audio", "aria-disabled": "true" });
      acciones.appendChild(bAudio); acciones.appendChild(bBajar);
    }
    var adj = [p.cv_path ? "CV" : "", p.audio_path ? "audio" : ""].filter(Boolean).join(" y ");
    caja.appendChild(el("h4", { texto: "Enviar los antecedentes de " + p.nombre }));
    caja.appendChild(el("div", { clase: "pn-reenviar-bloque" }, [
      el("h5", { texto: "Presentar a una ferretería por correo" + (adj ? ", con " + adj + " adjuntos" : "") }),
      el("div", { clase: "campo" }, [el("label", { for: selSol.id, texto: "Ferretería solicitante" }), selSol]),
      campoFerr,
      el("div", { clase: "campo" }, [el("label", { for: mail.id, texto: "Enviar a" }), mail]),
      el("div", { clase: "campo" }, [el("label", { for: nota.id, texto: "Mensaje (opcional)" }), nota]),
      el("label", { clase: "pn-check", for: chk.id }, [chk, " Incluir teléfono y correo del postulante"]),
      el("div", { clase: "pn-botones" }, [bEnviar]),
      msgCorreo,
    ]));
    caja.appendChild(el("div", { clase: "pn-reenviar-bloque" }, [
      el("h5", { texto: "Por WhatsApp: nombre, cargo y contacto" }),
      el("div", { clase: "campo" }, [el("label", { for: tel.id, texto: "Número (opcional)" }), tel]),
      acciones,
      aviso,
    ]));

    bEnviar.addEventListener("click", function () {
      var para = mail.value.trim().toLowerCase();
      msgCorreo.classList.remove("es-error");
      if (!correoValido(para)) { mail.focus(); msgCorreo.classList.add("es-error"); msgCorreo.textContent = "Escribe un correo válido."; return; }
      bEnviar.disabled = true; msgCorreo.textContent = "Enviando…";
      tokenVigente().then(function (tok) {
        return fetch(S.supabaseUrl + "/functions/v1/enviar-ficha", {
          method: "POST",
          headers: { apikey: S.supabaseAnonKey, Authorization: "Bearer " + tok, "Content-Type": "application/json" },
          body: JSON.stringify({
            postulante_id: p.id, para: para, incluir_contacto: chk.checked, nota: nota.value,
            solicitud_id: selSol.value && selSol.value !== "otra" ? selSol.value : null,
            ferreteria: selSol.value === "otra" ? ferr.value.trim() : null,
          }),
        });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok) throw new Error(d.error || ("error " + r.status));
          var n = (d.adjuntos || []).length;
          msgCorreo.textContent = "Enviado a " + para + (n ? " con " + n + (n === 1 ? " adjunto." : " adjuntos.") : ".");
          toast("Presentación enviada a " + para);
          if (d.envio) {
            (datos.envios[p.id] = datos.envios[p.id] || []).unshift(d.envio);
            var h = caja.parentElement.querySelector(".pn-envios"); if (h) pintarEnvios(p, h);
          } else if (d.registrado === false) {
            msgCorreo.classList.add("es-error");
            msgCorreo.textContent += " Ojo: el correo salió, pero no quedó guardado en el historial. Anótalo en Notas.";
          }
          // Queda marcado como enviado a ferretería, si aún estaba en una etapa anterior.
          if (p.estado === "nuevo" || p.estado === "contactado") {
            var li = caja.parentElement;
            guardar("postulantes", p, { estado: "presentado" }, li).then(function () {
              var se = li.querySelector(".pn-estado-sel"); if (se) se.value = "presentado";
              toast("Presentación enviada. Quedó como “Enviado a ferretería”.");
            }).catch(function () {});
          }
        });
      }).catch(function (e) { msgCorreo.classList.add("es-error"); msgCorreo.textContent = "No se pudo enviar: " + e.message; })
        .then(function () { bEnviar.disabled = false; });
    });
    function actualizar() {
      var texto = textoWhatsApp(p);
      var n = String(tel.value).replace(/\D/g, "");
      if (n.length === 9) n = "56" + n;
      bWa.href = "https://wa.me/" + (n.length >= 11 ? n : "") + "?text=" + encodeURIComponent(texto);
      bCopiar.dataset.texto = texto;
    }
    tel.addEventListener("input", actualizar);
    bCopiar.addEventListener("click", function () {
      var t = bCopiar.dataset.texto || "";
      (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
        .then(function () { toast("Texto copiado"); }, function () { window.prompt("Copia el texto:", t); });
    });
    actualizar();
    aviso.textContent = "Si no pones número, WhatsApp te deja elegir el contacto.";

    // Baja el audio ahora para poder compartir o descargar el archivo al tocar el botón.
    if (p.audio_path) {
      var ext = p.audio_path.split(".").pop();
      enlaceFirmado("audios", p.audio_path)
        .then(function (u) { return fetch(u); })
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
        .then(function (b) {
          var nombre = nombreArchivo(p, ext);
          bBajar.href = URL.createObjectURL(b); bBajar.download = nombre; bBajar.removeAttribute("aria-disabled");
          try { archivo = new File([b], nombre, { type: TIPOS_AUDIO[ext] || b.type }); } catch (e) { archivo = null; }
          if (archivo && navigator.canShare && navigator.canShare({ files: [archivo] })) bAudio.removeAttribute("disabled");
          else bAudio.remove();
        })
        .catch(function (e) { bAudio.remove(); bBajar.remove(); toast("No se pudo preparar el audio: " + e.message, true); });
    }

    if (bAudio) bAudio.addEventListener("click", function () {
      if (!archivo) return;
      navigator.share({ files: [archivo], title: "Audio de " + p.nombre, text: "Audio de presentación de " + p.nombre + " (" + p.cargo + ")" })
        .catch(function (e) { if (e && e.name !== "AbortError") toast("No se pudo compartir: " + e.message, true); });
    });
  }

  // ---------- Historial de envíos a ferreterías ----------
  // Muestra a qué ferretería y a qué correo se mandó cada postulante, cuándo, y
  // si la ferretería lo contrató (seguimiento a los 7 días). JOSE, 11 dic 2026.
  var DIAS_SEGUIMIENTO = 7;
  function soloFecha(iso) { return new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short" }); }
  function estadoSeguimiento(e) {
    if (e.contratado === true) {
      return "Contratado" + (e.sueldo_acordado ? " · sueldo " + pesos(e.sueldo_acordado) : "") +
        (e.cobro_total ? " · cobrar " + pesos(e.cobro_total) + " (10 % + IVA)" : "") +
        (e.confirmado_en ? " · confirmó " + (e.confirmado_por === "panel" ? "el equipo" : "la ferretería") + " el " + soloFecha(e.confirmado_en) : "");
    }
    if (e.contratado === false) return "No lo contrató" + (e.confirmado_en ? " (" + soloFecha(e.confirmado_en) + ")" : "");
    if (e.canal !== "correo") return "Sin seguimiento automático";
    if (e.seguimiento_enviado_en) return "Le preguntamos el " + soloFecha(e.seguimiento_enviado_en) + ", sin respuesta";
    return "Le preguntaremos el " + soloFecha(new Date(new Date(e.creado).getTime() + DIAS_SEGUIMIENTO * 86400000).toISOString());
  }
  function marcarContratacion(p, e, contratado, cont) {
    var sueldo = null;
    if (contratado) {
      var t = window.prompt("Sueldo bruto mensual acordado para " + p.nombre + " (en pesos):", "");
      if (t === null) return;
      sueldo = Number(String(t).replace(/\D/g, ""));
      if (!sueldo || sueldo < 100000 || sueldo > 20000000) { toast("Escribe el sueldo en pesos, por ejemplo 650.000", true); return; }
    }
    var cambios = { contratado: contratado, sueldo_acordado: sueldo, confirmado_en: new Date().toISOString(), confirmado_por: "panel" };
    api("/rest/v1/envios_postulantes?id=eq." + encodeURIComponent(e.id), { method: "PATCH", body: cambios, prefer: "return=representation" })
      .then(function (filas) {
        Object.keys((filas && filas[0]) || cambios).forEach(function (k) { e[k] = ((filas && filas[0]) || cambios)[k]; });
        pintarEnvios(p, cont);
        toast("Guardado");
        if (contratado && p.estado !== "contratado") {
          var li = cont.parentElement;
          guardar("postulantes", p, { estado: "contratado" }, li).then(function () {
            var se = li.querySelector(".pn-estado-sel"); if (se) se.value = "contratado";
          }).catch(function () {});
        }
      })
      .catch(function (err) { toast("No se guardó: " + err.message, true); });
  }
  function pintarEnvios(p, cont) {
    cont.textContent = "";
    var lista = enviosDe(p);
    if (!lista.length) {
      cont.hidden = p.estado !== "presentado";
      if (!cont.hidden) cont.appendChild(el("p", { clase: "pn-envios-vacio", texto: "Marcado como enviado, sin registro de a qué ferretería." }));
      return;
    }
    cont.hidden = false;
    cont.appendChild(el("p", { clase: "pn-envios-titulo", texto: lista.length === 1 ? "Enviado a:" : "Enviado a (" + lista.length + "):" }));
    var ul = el("ul", {});
    lista.forEach(function (e) {
      var quien = e.ferreteria || "Ferretería sin nombre";
      var extra = [e.canal === "whatsapp" ? "WhatsApp " + e.para : e.para, fecha(e.creado)];
      if (e.enviado_por) extra.push("por " + e.enviado_por);
      var item = el("li", {}, [el("strong", { texto: quien }), " · " + extra.join(" · ")]);
      var seg = el("div", { clase: "pn-envios-seg" + (e.contratado === true ? " es-contratado" : "") }, [estadoSeguimiento(e)]);
      if (e.contratado === null || e.contratado === undefined) {
        var bSi = el("button", { type: "button", clase: "pn-link", texto: "Marcar contratado" });
        var bNo = el("button", { type: "button", clase: "pn-link", texto: "No lo contrató" });
        bSi.addEventListener("click", function () { marcarContratacion(p, e, true, cont); });
        bNo.addEventListener("click", function () { marcarContratacion(p, e, false, cont); });
        seg.appendChild(el("span", { clase: "pn-envios-acciones" }, [bSi, bNo]));
      }
      item.appendChild(seg);
      ul.appendChild(item);
    });
    cont.appendChild(ul);
  }

  // ---------- Pintar postulaciones ----------
  function pintarEstadosPost() { botonesEstado($("#post-estados"), ESTADOS_POST, datos.post, filtro.post, pintarPost); $("#n-post").textContent = datos.post.filter(function (p) { return p.estado === "nuevo"; }).length; }
  function pintarPost() {
    pintarEstadosPost();
    var f = filtro.post;
    var lista = datos.post.filter(function (p) {
      if (f.estado && p.estado !== f.estado) return false;
      if (f.cargo && p.cargo !== f.cargo) return false;
      if (f.comuna && p.comuna !== f.comuna) return false;
      var enviadoA = enviosDe(p).map(function (e) { return (e.ferreteria || "") + " " + e.para; }).join(" ");
      if (f.texto && normal([p.nombre, p.telefono, p.correo, p.ultimo_trabajo, p.comuna, p.cargo, p.notas, enviadoA].join(" ")).indexOf(f.texto) < 0) return false;
      return true;
    });
    // En un cruce, primero los de la misma comuna.
    if (cruce) lista.sort(function (a, b) { return (b.comuna === cruce.comuna) - (a.comuna === cruce.comuna); });
    var ul = $("#post-lista"); ul.textContent = "";
    $("#post-vacio").hidden = lista.length > 0;
    lista.forEach(function (p) { ul.appendChild(tarjetaPost(p)); });
  }
  function tarjetaPost(p) {
    var li = el("li", { clase: "pn-tarjeta" }); li.dataset.estado = p.estado;
    var meta = el("div", { clase: "pn-meta" }, [
      el("span", {}, [el("strong", { texto: p.cargo })]),
      el("span", { texto: p.comuna || "Sin comuna" }),
      el("span", { texto: p.anos_experiencia == null ? "Experiencia por preguntar" : p.anos_experiencia + (p.anos_experiencia === 1 ? " año" : " años") }),
      el("span", { texto: fecha(p.creado) }),
    ]);
    if (cruce && p.comuna === cruce.comuna) meta.appendChild(el("span", {}, [el("strong", { texto: "Misma comuna" })]));
    li.appendChild(el("div", { clase: "pn-fila" }, [
      el("div", { clase: "pn-quien" }, [el("h3", { texto: p.nombre }), meta]),
      selectorEstado(ESTADOS_POST, p, "postulantes", li),
    ]));
    var hist = el("div", { clase: "pn-envios" });
    pintarEnvios(p, hist);
    li.appendChild(hist);

    var saludo = "Hola " + p.nombre.split(" ")[0] + ", te escribo de Ferrepega por tu postulación a " + p.cargo + ".";
    var botones = el("div", { clase: "pn-botones" }, [
      el("a", { clase: "pn-boton es-wa", href: waLink(p.telefono, saludo), target: "_blank", rel: "noopener", texto: "WhatsApp" }),
      el("a", { clase: "pn-boton", href: "tel:" + p.telefono, texto: "Llamar " + telVisible(p.telefono) }),
    ]);
    if (p.correo) botones.appendChild(el("a", { clase: "pn-boton", href: "mailto:" + p.correo, texto: "Correo" }));
    if (p.audio_path) {
      var bau = el("button", { type: "button", clase: "pn-boton", texto: "Escuchar audio" });
      bau.addEventListener("click", function () { escucharAudio(p.audio_path, bau, botones); });
      botones.appendChild(bau);
    }
    if (p.cv_path) {
      var bcv = el("button", { type: "button", clase: "pn-boton", texto: "Ver CV" });
      bcv.addEventListener("click", function () { abrirCv(p.cv_path, bcv); });
      botones.appendChild(bcv);
    }
    var bre = el("button", { type: "button", clase: "pn-boton es-reenviar", "aria-expanded": "false", texto: "Enviar a…" });
    botones.appendChild(bre);
    li.appendChild(botones);
    var caja = el("div", { clase: "pn-reenviar", hidden: "" });
    li.appendChild(caja);
    bre.addEventListener("click", function () {
      var abrir = caja.hidden;
      caja.hidden = !abrir; bre.setAttribute("aria-expanded", String(abrir));
      if (abrir && !caja.firstChild) armarReenvio(p, caja);
    });

    var filas = [
      ["Correo", p.correo],
      ["Último trabajo", p.ultimo_trabajo],
      ["Disponibilidad", p.disponibilidad],
      ["Sueldo esperado", pesos(p.sueldo_esperado)],
      ["Productos que conoce", p.productos],
      ["Licencia", p.licencia_clase ? p.licencia_clase + (p.licencia_vigente ? ", vigente" : ", no vigente") : ""],
      ["Origen", p.origen],
    ].filter(function (x) { return x[1]; });
    var dl = el("dl", { clase: "pn-detalle" });
    filas.forEach(function (x) { dl.appendChild(el("dt", { texto: x[0] })); dl.appendChild(el("dd", { texto: x[1] })); });
    li.appendChild(el("details", {}, [el("summary", { texto: "Ver detalle" }), dl]));
    li.appendChild(cajaNotas(p, "postulantes", "np-"));
    return li;
  }

  // ---------- Pintar solicitudes ----------
  function pintarEstadosSol() { botonesEstado($("#sol-estados"), ESTADOS_SOL, datos.sol, filtro.sol, pintarSol); $("#n-sol").textContent = datos.sol.filter(function (s) { return s.estado === "nueva"; }).length; }
  function pintarSol() {
    pintarEstadosSol();
    var lista = datos.sol.filter(function (s) { return !filtro.sol.estado || s.estado === filtro.sol.estado; });
    var ul = $("#sol-lista"); ul.textContent = "";
    $("#sol-vacio").hidden = lista.length > 0;
    lista.forEach(function (s) { ul.appendChild(tarjetaSol(s)); });
  }
  function tarjetaSol(s) {
    var li = el("li", { clase: "pn-tarjeta" }); li.dataset.estado = s.estado;
    var calzan = datos.post.filter(function (p) { return p.cargo === s.cargo && p.estado !== "descartado" && p.estado !== "contratado"; }).length;
    var enviados = datos.post.filter(function (p) { return enviosDe(p).some(function (e) { return e.solicitud_id === s.id; }); }).length;
    li.appendChild(el("div", { clase: "pn-fila" }, [
      el("div", { clase: "pn-quien" }, [
        el("h3", { texto: s.ferreteria }),
        el("div", { clase: "pn-meta" }, [
          el("span", {}, [el("strong", { texto: s.cargo })]),
          el("span", { texto: s.comuna }),
          el("span", { texto: "Contacto: " + s.contacto }),
          el("span", { texto: fecha(s.creado) }),
          enviados ? el("span", {}, [el("strong", { texto: "Postulantes enviados: " + enviados })]) : null,
        ]),
      ]),
      selectorEstado(ESTADOS_SOL, s, "solicitudes_ferreterias", li),
    ]));
    if (s.detalles) li.appendChild(el("p", { texto: s.detalles }));
    var saludo = "Hola " + s.contacto.split(" ")[0] + ", te escribo de Ferrepega por tu solicitud de " + s.cargo + ".";
    var bc = el("button", { type: "button", clase: "pn-boton", texto: "Ver postulantes que calzan (" + calzan + ")" });
    bc.addEventListener("click", function () { mostrarCruce(s); });
    li.appendChild(el("div", { clase: "pn-botones" }, [
      el("a", { clase: "pn-boton es-wa", href: waLink(s.telefono, saludo), target: "_blank", rel: "noopener", texto: "WhatsApp" }),
      el("a", { clase: "pn-boton", href: "tel:" + s.telefono, texto: "Llamar " + telVisible(s.telefono) }),
      bc,
    ]));
    li.appendChild(cajaNotas(s, "solicitudes_ferreterias", "ns-"));
    return li;
  }

  function pintar() { pintarPost(); pintarSol(); }

  // ---------- Pestañas ----------
  function pestana(cual) {
    $("#t-post").setAttribute("aria-selected", String(cual === "post"));
    $("#t-sol").setAttribute("aria-selected", String(cual === "sol"));
    $("#s-post").hidden = cual !== "post";
    $("#s-sol").hidden = cual !== "sol";
  }
  $("#t-post").addEventListener("click", function () { pestana("post"); });
  $("#t-sol").addEventListener("click", function () { pestana("sol"); });

  // ---------- Inicio ----------
  function entrarAlPanel() {
    return api("/rest/v1/rpc/es_admin", { method: "POST", body: {} }).then(function (esAdmin) {
      if (!esAdmin) {
        $("#sinpermiso-texto").textContent = "Entraste como " + (sesion.email || "otro correo") + ", que no está autorizado para ver el panel.";
        ver("#v-sinpermiso"); return;
      }
      return cargar().then(function () { ver("#v-panel"); });
    });
  }

  try { $("#e-correo").value = localStorage.getItem("fp-panel-correo") || ""; } catch (e) {}
  var retorno = leerRetorno();
  if (retorno && retorno.error) {
    ver("#v-entrar");
    var m = $("#entrar-msg"); m.classList.add("es-error");
    m.textContent = "El enlace no sirvió (" + retorno.error + "). Entra con tu contraseña o pide un enlace nuevo; cada enlace se usa una sola vez y vence en 15 minutos.";
  } else {
    if (retorno) guardarSesion(retorno); else sesion = leerSesion();
    if (!sesion) ver("#v-entrar");
    else entrarAlPanel()
      .then(function () { if (retorno && !$("#v-panel").hidden) abrirClave(true); })
      .catch(function (e) { ver("#v-entrar"); toast(e.message, true); });
  }
})();
