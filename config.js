// Configuración de la marca. Para replicar el sitio en otro rubro,
// se cambia este archivo y nada más.
window.SITIO = {
  marca: "Ferrepega",
  rubro: "ferreterías",
  dominio: "ferrepega.cl",
  lema: "La bolsa de empleo de las ferreterías",

  // Número de WhatsApp Business en formato internacional, sin + ni espacios.
  // Ejemplo: "56912345678". Vacío = el botón de WhatsApp queda desactivado.
  whatsapp: "56955284862",
  mensajeWhatsappPostulante: "Hola, vengo de la página web y busco pega en ferretería.",

  // Proyecto de Supabase "ferrepega" (São Paulo). La clave publicable es pública por diseño:
  // las políticas de la base solo le permiten insertar, nunca leer.
  supabaseUrl: "https://vweeqvaoxbxhthxotdts.supabase.co",
  supabaseAnonKey: "sb_publishable_eW9R_lSmV1wJdMiE3IdOVA_iFMeqBkO",

  cargos: [
    "Chofer",
    "Vendedor de mesón",
    "Vendedor industrial",
    "Bodeguero",
    "Cajero",
    "Junior",
    "Administrativo",
    "Ayudante de contabilidad",
    "Otro",
  ],
  // Lo que busca una ferretería en cada cargo (fichas de la portada).
  detalleCargos: {
    "Chofer": "Despacho a obra y a domicilio en camión 3/4 o camioneta. Licencia B o A4 al día.",
    "Vendedor de mesón": "Atiende público, conoce el producto y cotiza rápido aunque haya fila.",
    "Vendedor industrial": "Visita obras y empresas, cuida su cartera y cierra pedidos grandes.",
    "Bodeguero": "Recibe, ordena y prepara despachos. Si maneja grúa horquilla (licencia D), mejor.",
    "Cajero": "Boletas, facturas y cuadratura de caja al cierre.",
    "Junior": "Apoyo en tienda, reparto menor y trámites.",
    "Administrativo": "Facturación, compras, guías de despacho y apoyo a la gerencia.",
    "Ayudante de contabilidad": "Conciliaciones, remuneraciones y apoyo al contador.",
  },

  // Cargo que activa las preguntas de licencia.
  cargoConLicencia: "Chofer",
  clasesLicencia: ["B", "A1", "A2", "A3", "A4", "A5", "C", "D", "Otra"],

  textos: {
    heroTitulo: "La pega está en la ferretería",
    heroBajada:
      "Conectamos a choferes, vendedores de mesón y de industria, bodegueros y administrativos con ferreterías que necesitan gente. Postular es gratis y se hace desde el celular.",
    botonPega: "Busco pega",
    botonPersonal: "Busco personal",
    pegaTitulo: "Postula en un minuto",
    pegaBajada: "Gratis y sin currículum. Solo tu nombre, tu WhatsApp y el cargo.",
    personalTitulo: "Cuéntanos qué cargo necesitas",
    personalBajada: "Te llamamos para conocer el puesto y te presentamos candidatos del rubro.",
    consentimiento:
      "Autorizo a Ferrepega a guardar mis datos, mi currículum y mi audio, y a mostrarlos solo a ferreterías registradas que buscan personal. Puedo pedir que los borren cuando quiera escribiendo BORRAR al WhatsApp de Ferrepega, +56 9 5528 4862.",
    consentimientoFerreteria:
      "Autorizo a Ferrepega a guardar los datos de esta solicitud y a usarlos para presentarme candidatos y contactarme. Puedo pedir que los borren cuando quiera escribiendo BORRAR al WhatsApp de Ferrepega, +56 9 5528 4862.",
    // POR CONFIRMAR con JOSE: responsable, correo de contacto y plazo de guarda.
    detalleDatos:
      "Responsable de tus datos: Ferrepega. Para verlos, corregirlos o borrarlos escribe BORRAR a nuestro WhatsApp. Los guardamos hasta 12 meses.",
    graciasPostulante:
      "Quedaste inscrito. Si una ferretería busca a alguien como tú, te escribimos por WhatsApp.",
    graciasFerreteria: "Recibimos tu solicitud. Te llamamos para conocer el cargo.",
    // Cobro a ferreterías (JOSE, 13 dic 2026). Se muestra en el formulario "Busco personal".
    cobroTitulo: "¿Cuánto cuesta?",
    cobroFerreteria:
      "Inscribirse y recibir candidatos no tiene costo. Solo si contratas a una persona que te presentamos, pagas una vez el 10 % del sueldo acordado, más IVA.",
    // Beneficio de lanzamiento elegido por JOSE el 13 dic 2026 (en vez de un descuento).
    descuentoLanzamiento:
      "Las 20 primeras ferreterías inscritas tienen reemplazo garantizado en su primera contratación: si esa persona se va en los primeros 60 días, te buscamos otra sin volver a cobrarte.",
  },

  // Comunas sugeridas en el formulario (se puede escribir cualquier otra).
  comunas: [
    "Cerrillos", "Cerro Navia", "Conchalí", "El Bosque", "Estación Central", "Huechuraba",
    "Independencia", "La Cisterna", "La Florida", "La Granja", "La Pintana", "La Reina",
    "Las Condes", "Lo Barnechea", "Lo Espejo", "Lo Prado", "Macul", "Maipú", "Ñuñoa",
    "Pedro Aguirre Cerda", "Peñalolén", "Providencia", "Pudahuel", "Quilicura",
    "Quinta Normal", "Recoleta", "Renca", "San Joaquín", "San Miguel", "San Ramón",
    "Santiago", "Vitacura", "Puente Alto", "San Bernardo", "Colina", "Lampa",
    "Padre Hurtado", "Peñaflor", "Talagante", "Buin", "Melipilla",
  ],
};
