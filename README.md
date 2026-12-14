# Ferrepega

Primera versión de ferrepega.cl, la bolsa de empleo para ferreterías.

Una página con dos caminos: **Busco pega** (WhatsApp o formulario de postulante) y **Busco personal** (formulario para ferreterías). Tema claro y oscuro con selector visible; parte en el tema del sistema y recuerda la elección.

## Cómo está hecho

- HTML, CSS y JavaScript sin dependencias ni paso de compilación. Pesa unos 30 KB.
- `config.js` tiene la marca, los cargos, los textos, el número de WhatsApp y las claves públicas de Supabase. Para replicar el sitio en otro rubro se cambia solo ese archivo.
- Los formularios guardan en **Supabase** (tablas `postulantes` y `solicitudes_ferreterias`). La clave pública solo permite insertar: nadie puede leer los datos desde internet.
- El currículum en PDF va a un bucket **privado** (`curriculums`), máximo 5 MB.
- Cada registro nuevo dispara un correo de aviso (Edge Function `aviso-registro` + Resend). El correo trae un enlace al currículum válido 7 días y un botón para abrir el chat de WhatsApp.
- Se publica en **Cloudflare Pages**. `_headers` agrega cabeceras de seguridad.

## Puesta en marcha

### 1. Supabase
1. Crea un proyecto en [supabase.com](https://supabase.com) con región **South America (São Paulo)**.
2. En SQL Editor pega y ejecuta `supabase/migrations/20261204000000_inicio.sql`.
3. En Settings > API copia la *Project URL* y la clave *anon public* a `config.js`.

### 2. Aviso por correo
1. Crea una cuenta en [resend.com](https://resend.com) (gratis hasta 3.000 correos al mes) y verifica el dominio `ferrepega.cl` (agrega los registros DNS que te indique).
2. En Supabase > Edge Functions crea la función `aviso-registro` con el código de `supabase/functions/aviso-registro/index.ts` y desactiva "Verify JWT".
3. En Edge Functions > Secrets agrega `RESEND_API_KEY`, `AVISO_PARA`, `AVISO_DESDE` (ej. `Ferrepega <avisos@ferrepega.cl>`) y `WEBHOOK_SECRETO` (un texto largo al azar).
4. En Database > Webhooks crea dos webhooks, uno por tabla, evento **Insert**, tipo *Supabase Edge Function* → `aviso-registro`, con la cabecera `x-webhook-secreto` igual a `WEBHOOK_SECRETO`.

### 3. Cloudflare Pages
1. Workers & Pages > Create > Pages > conectar el repositorio `ferrepega`.
2. Framework: *None*. Build command: vacío. Output directory: `/`.
3. Custom domains: agrega `ferrepega.cl` y `www.ferrepega.cl`. Si el DNS del dominio pasa a Cloudflare, cambia los servidores de nombre en NIC Chile por los que indique Cloudflare.

### 4. WhatsApp
Pon el número en `config.js` (`whatsapp: "569XXXXXXXX"`). Mientras esté vacío, el botón aparece desactivado.

## Ver los registros

Supabase > Table Editor. Ahí cambias `estado` (nuevo, contactado, presentado, contratado, descartado) y `origen` de cada postulante. Los registros que entren por WhatsApp se pueden cargar a mano con `origen = whatsapp`.

Para borrar a alguien que pidió BORRAR: elimina su fila y, si tenía, su PDF en Storage > curriculums.

## Fotos de la portada

La portada muestra tres fotos del equipo (generadas con IA, 8 dic 2026) en `img/`:
`equipo-trabajando-1200.webp`, `equipo-trabajando-720.webp`, `equipo-sala-720.webp` y `equipo-bodega-720.webp`.

**Ojo:** esos cuatro archivos están publicados en https://ferrepega.cl/img/ pero todavía no están en este repositorio.
Antes de volver a publicar el sitio hay que bajarlos desde ahí e incluirlos en la subida; si faltan, la portada queda sin fotos.
Para cambiarlas, reemplaza los archivos manteniendo los nombres y la proporción 4:3.

## Probar en local

```
python3 -m http.server 8000
```
y abre http://localhost:8000.

## Si cambias el script del `<head>`

`_headers` permite ese script por su hash. Si lo editas, recalcula el hash:
```
python3 -c "import re,hashlib,base64;s=re.search(r'<script>(.*?)</script>',open('index.html').read(),re.S).group(1);print('sha256-'+base64.b64encode(hashlib.sha256(s.encode()).digest()).decode())"
```

## Fuera de esta versión

Cuentas de usuario, panel de búsqueda para ferreterías y pagos quedan para la segunda etapa.

## Completar la ficha por enlace (12 dic 2026)

Quien postula con la ficha corta deja solo nombre, WhatsApp y cargo. Cada postulante tiene un enlace personal
`https://ferrepega.cl/completar/#<token_ficha>` que le muestra solo las preguntas que le faltan y guarda las respuestas
en su misma postulación (también en la otra, si postuló a dos cargos). Nunca pisa un dato que ya estaba.

- Base: `supabase/migrations/20261212140000_completar_ficha.sql` (columna `token_ficha`, columna `ficha_completada` y las funciones `ficha_pendiente` y `completar_ficha`). La clave pública sigue sin poder leer la tabla.
- Página: `completar/` (claro y oscuro, sin scripts en línea, así que `_headers` no cambia).
- Panel: si la ficha está incompleta, el botón WhatsApp de cada postulante ya trae el mensaje con su enlace, y la tarjeta dice "Ficha incompleta" o "Completó su ficha".

## Respuestas por WhatsApp a la ficha (12 dic 2026, preparado y apagado)

`supabase/functions/whatsapp-respuestas` recibe de Meta los mensajes que llegan al WhatsApp de Ferrepega.
Si el número es de un postulante vigente, guarda el mensaje en `whatsapp_entrantes`, lo agrega a sus notas,
saca los datos que le faltan (con Claude si hay `ANTHROPIC_API_KEY`; si no, lee respuestas numeradas) y los guarda
con la misma `completar_ficha` del enlace personal. Un PDF se guarda como CV si no tenía. No responde nada salvo `RESPONDER=si`.

Para que lleguen los mensajes, el número tiene que estar conectado a la API de WhatsApp de Meta.
Ojo: registrar el número directo en la API lo saca de la app WhatsApp Business del celular. Para seguir usando
la app hay que conectarlo en modo coexistencia, que Meta solo ofrece a través de un proveedor o socio.

Pruebas del lector de respuestas: `node --experimental-strip-types --test supabase/functions/whatsapp-respuestas/extraer.test.ts`

## Fichas incompletas sin costo (14 dic 2026, armado y apagado)

Meta clasificó la plantilla como marketing (cobra), así que no se manda ninguna plantilla. El flujo gratis es:

1. **Panel:** filtro "Ficha incompleta". En cada uno, el botón WhatsApp abre wa.me con un saludo sin enlace
   que pide responder; JOSE lo manda desde su celular. El botón "Enviar enlace" abre wa.me con el enlace personal.
2. **Respuesta automática:** cuando el postulante contesta, `whatsapp-respuestas` (webhook tipo "meta" de Kapso)
   le manda su enlace `/completar/#<token>` una sola vez (`enlace_ficha_enviado`). Es gratis porque va dentro
   de las 24 horas que abre su mensaje. Apagada mientras `ENVIAR_ENLACE` no sea `si`.
3. **Correo:** `supabase/functions/aviso-fichas` manda una vez por Resend (como aviso-registro) el enlace a quien
   dejó correo y tiene la ficha incompleta, 30 minutos después de inscribirse. Cada 30 minutos por pg_cron
   (`supabase/manual/programar_aviso_fichas.sql`). Apagado mientras `ACTIVO` no sea `si`.

Para encender, con el sí de JOSE: publicar el sitio (sin eso el enlace no abre), aplicar la migración
`20261214030000_aviso_ficha.sql`, cargar los secrets (`PROVEEDOR=kapso`, `KAPSO_API_KEY`, `KAPSO_PHONE_NUMBER_ID`,
`KAPSO_WEBHOOK_SECRET`; `RESEND_API_KEY` y `AVISO_DESDE` ya existen), desplegar las dos funciones, crear el webhook
en Kapso, correr el SQL de pg_cron y poner `ENVIAR_ENLACE=si` y `ACTIVO=si`.
