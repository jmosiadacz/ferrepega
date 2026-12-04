// Configuración de la marca. Para replicar el sitio en otro rubro,
// se cambia este archivo y nada más.
window.SITIO = {
  marca: "Ferrepega",
  rubro: "ferreterías",
  dominio: "ferrepega.cl",
  lema: "La bolsa de empleo de las ferreterías",

  // Número de WhatsApp Business en formato internacional, sin + ni espacios.
  // Ejemplo: "56912345678". Vacío = el botón de WhatsApp queda desactivado.
  whatsapp: "",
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
  // Cargo que activa las preguntas de licencia.
  cargoConLicencia: "Chofer",
  clasesLicencia: ["B", "A1", "A2", "A3", "A4", "A5", "C", "D", "Otra"],

  textos: {
    heroTitulo: "Pega en ferreterías, sin vueltas",
    heroBajada:
      "Conectamos a choferes, vendedores, bodegueros y administrativos con ferreterías que necesitan gente.",
    botonPega: "Busco pega",
    botonPersonal: "Busco personal",
    pegaTitulo: "Postula en dos minutos",
    pegaBajada: "Gratis y sin currículum. Elige cómo quieres postular.",
    personalTitulo: "Cuéntanos qué cargo necesitas",
    personalBajada: "Te llamamos para conocer el puesto y te presentamos candidatos del rubro.",
    consentimiento:
      "Autorizo a Ferrepega a guardar mis datos y compartirlos solo con ferreterías que busquen personal. Puedo pedir que los borren cuando quiera.",
    // POR CONFIRMAR con JOSE: responsable, correo de contacto y plazo de guarda.
    detalleDatos:
      "Responsable de tus datos: Ferrepega. Para verlos, corregirlos o borrarlos escribe BORRAR a nuestro WhatsApp. Los guardamos hasta 12 meses.",
    graciasPostulante:
      "Quedaste inscrito. Si una ferretería busca a alguien como tú, te escribimos por WhatsApp.",
    graciasFerreteria: "Recibimos tu solicitud. Te llamamos para conocer el cargo.",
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
