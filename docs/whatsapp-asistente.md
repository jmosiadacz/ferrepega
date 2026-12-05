# Asistente de postulación por WhatsApp

Estado: **preparado, sin activar** (5 dic 2026). Se decide tras la evaluación del piloto del 9 de diciembre.

La persona escribe al WhatsApp de Ferrepega y el asistente le hace la bienvenida con consentimiento, las 5 preguntas, le pide un audio de 1 minuto y el CV opcional. La postulación cae en `postulantes` con `origen = whatsapp`, igual que el formulario, y llega el mismo correo de aviso. Se ve en el panel con su audio y su CV.

## Piezas

| Archivo | Qué hace |
|---|---|
| `supabase/functions/whatsapp-postulacion/flujo.ts` | La conversación: textos aprobados, pasos, BORRAR, POSTULAR. Sin red. |
| `supabase/functions/whatsapp-postulacion/index.ts` | Webhook: valida la firma, guarda el estado, baja audio y CV, inserta la postulación. Apagado mientras `BOT_ACTIVO` no sea `si`. |
| `supabase/functions/whatsapp-postulacion/flujo.test.ts` | 8 pruebas del flujo. |
| `supabase/migrations/20261205160000_whatsapp_asistente.sql` | Tablas de sesión, `respuestas` en postulantes, CV en foto, años de experiencia opcional. |
| `panel/panel.js` | Muestra las respuestas completas de WhatsApp en "Ver detalle". |

Probar el flujo:

```
node --experimental-strip-types --test supabase/functions/whatsapp-postulacion/flujo.test.ts
# o: deno test supabase/functions/whatsapp-postulacion/flujo.test.ts
```

## Cómo se comporta

- Todo lo inicia la persona, así que el asistente solo responde dentro de la ventana de 24 horas. No usa plantillas pagadas.
- **BORRAR**, en cualquier momento, borra la sesión, todas las postulaciones con ese teléfono (web o WhatsApp) y sus archivos.
- Si alguien deja la conversación a medias y vuelve, retoma donde quedó. Pasados 7 días parte de cero. Las conversaciones abandonadas se borran a los 30 días.
- Un número que no es chileno (+56) recibe un aviso y no se guarda, porque la tabla exige `+569XXXXXXXX`.
- El cargo se guarda con los mismos nombres del formulario ("vendedor de industria" queda como "Vendedor industrial") para que el panel filtre igual.
- La pregunta 4 se separa según el cargo: al chofer le pregunta la licencia; al resto, sistemas o productos.
- Si la persona no puede mandar audio, escribe SALTAR.

## Opciones comparadas (precios vigentes a dic 2026)

Desde el 1 de octubre de 2026 Meta cobra los mensajes de servicio (respuestas dentro de las 24 horas): **1.000 gratis al mes por número** y luego unos **US$0,02 por mensaje en Chile**. Cada postulación completa son unas 9 respuestas del asistente. Fuentes: [precios de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing), [360dialog sobre el cambio de octubre](https://360dialog.com/blog/whatsapp-service-message-charging-october-2026/), [aviso de Twilio](https://support.twilio.com/hc/en-us/articles/53100480177819-Notice-Changes-to-WhatsApp-s-Pricing-October-2026).

| Opción | Costo fijo | Costo por postulación | ¿Mismo número que hoy? | Esfuerzo |
|---|---|---|---|---|
| **A. Cloud API de Meta directa + esta Edge Function** | US$0 | Gratis hasta ~110 al mes; después ~US$0,18 | No. La coexistencia app + API exige pasar por un proveedor o socio de Meta ([requisitos](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users)). Se usa un número nuevo solo para postular. | Bajo: código listo |
| **B. 360dialog + esta Edge Function** | €49 al mes por número ([fuente](https://ezcontact.ai/en/blog/2026-07-04-360dialog-pricing-2026-real-monthly-costs-api-fees)) | Igual que A (sin recargo) | Sí, con coexistencia ([requisitos](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence)) | Bajo: el código ya soporta `PROVEEDOR=360dialog` |
| C. Twilio | US$0 | Lo de Meta + US$0,005 por cada mensaje enviado o recibido (~US$0,09 más) | No: hay que borrar la cuenta de la app ([guía](https://www.twilio.com/docs/whatsapp/self-sign-up)) | Medio: otro formato de webhook |
| D. Plataformas con agente (YCloud, Wati, respond.io) | De gratis a ~US$100 al mes | Lo de Meta | Algunas ofrecen coexistencia | Alto para dejar audio y CV en Supabase igual que el formulario |

### Coexistencia: lo que cambia en la app si se usa el mismo número (opción B)

- La app debe abrirse al menos cada 13 días y llevar 7 días o más activa.
- Se desactivan las listas de difusión, los mensajes temporales y "ver una vez".
- Los mensajes de bienvenida y ausencia de la app chocarían con el asistente: hay que apagarlos.
- Los mensajes escritos a mano desde la app siguen siendo gratis.

## Recomendación

**Opción A con un número nuevo dedicado a postulaciones.** No tiene costo fijo, las primeras ~110 postulaciones del mes salen gratis y el código está listo. El número actual (+56 9 5528 4862) sigue en la app para hablar con ferreterías y atender casos a mano. Si más adelante se quiere un solo número, se cambia a 360dialog con dos secrets, sin tocar el código.

## Pasos para activarlo (opción A)

Solo JOSE:
1. Conseguir un chip prepago nuevo que nunca haya tenido WhatsApp y pueda recibir SMS.
2. En [developers.facebook.com](https://developers.facebook.com) crear una app tipo Business con el producto WhatsApp, dentro del portafolio de Ferrepega. Agregar el número, verificarlo por SMS y pedir el nombre visible "Ferrepega".
3. Agregar un método de pago en Billing Hub (Meta lo exige desde el 1 oct 2026 para los mensajes de servicio).
4. Iniciar la verificación del negocio en el portafolio. No bloquea responder, pero sube límites y puede tardar semanas.
5. Crear un usuario del sistema con permiso sobre la cuenta de WhatsApp y generar un token permanente.
6. Cargar en Supabase > Edge Functions > Secrets: `WA_TOKEN`, `WA_PHONE_NUMBER_ID`, `META_APP_SECRET`, `WA_VERIFY_TOKEN`, `PROVEEDOR=meta`, `BOT_ACTIVO=no`.

Claude, con el visto bueno de JOSE:
7. Aplicar la migración y desplegar la función `whatsapp-postulacion` (queda apagada).
8. Registrar el webhook en Meta: `https://vweeqvaoxbxhthxotdts.supabase.co/functions/v1/whatsapp-postulacion`, campo `messages`.
9. Probar con el teléfono de JOSE, revisar que la fila, el audio y el aviso por correo lleguen bien, y recién ahí poner `BOT_ACTIVO=si`.
10. Cambiar el botón "Postular por WhatsApp" del sitio y la bienvenida del número actual para que apunten al número nuevo.

Para apagarlo en cualquier momento: `BOT_ACTIVO=no`.
