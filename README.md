# Klab CRM

Bandeja única para los mensajes de mail, Instagram y WhatsApp. Cada conversación es un ticket con su historial, y los canales de un mismo cliente se unen por CUIT o DNI.

**Demo:** https://diegolegui7.github.io/klab-crm/ (datos inventados, corre en tu navegador y no envía nada)

## Qué hace

- Tickets con estado, prioridad, responsable, notas internas y registro de cada cambio.
- Si alguien nuevo escribe su CUIT o su DNI, queda cargado en su ficha. Si ese documento ya es de otra ficha, el caso entra igual pero separado, y alguien del equipo lo une con un clic: saber un CUIT no prueba ser de esa empresa. Todo queda registrado y se puede deshacer. El CUIT se valida con su dígito verificador; el DNI no tiene, por eso solo se toma si lo nombran o si se lo pedimos.
- Formulario propio en `/consulta`: quien lo completa entra como caso con sus datos, sin depender de Google ni de Meta. Con `?de=instagram`, `?de=whatsapp` o `?de=web` queda anotado de dónde vino.
- Cada caso es Ventas, Soporte o Sin clasificar. En Instagram, una respuesta automática pregunta cuál es, pide nombre, empresa, CUIT o DNI y el motivo, y lo carga en el caso (se edita en "Respuesta automática"). Si también está activa la de Meta Business Suite, apagá una de las dos al conectar el CRM para no saludar dos veces.
- Cuando la persona completa sus datos, sale un aviso de seguimiento a su mail y a su WhatsApp. El de WhatsApp necesita una plantilla aprobada por Meta (`WA_PLANTILLA_AVISO`). Si no puede salir, el motivo queda anotado en el caso.
- Los casos se cierran y se reabren. Al eliminarlos van a Eliminados, de donde se restauran o se borran para siempre.
- `data/real/Seguimiento de clientes.xlsx` se actualiza solo, con una fila por caso: datos del cliente, consulta, estado y última nota interna. Se regenera entero, así que lo que escribas a mano ahí se pierde: usá las notas internas. Con `EXCEL_RUTA` lo guardás en otro lugar.
- Historial del cliente completo, con todos sus canales en un solo hilo.
- Lo que se responde desde Gmail o la app de Instagram también queda en el historial.
- Los boletines y correos automáticos van a una vista aparte.

## Usarlo

Necesita [Node.js](https://nodejs.org) 22.13 o más nuevo.

1. `npm install --omit=dev`
2. Copiá `.env.example` como `.env` y completá los canales que quieras conectar.
3. `npm start` (en Windows, doble clic en `Abrir CRM.bat`).
4. La primera vez, abrí el enlace que aparece en la ventana para crear tu usuario.

### Mail
De la casilla entran las respuestas a casos que ya existen y los mails nuevos de contactos registrados (los que ya dejaron ese mail en un caso), que abren un caso nuevo en su misma ficha. Los del propio equipo no abren casos. Los demás mails no se descargan ni se guardan: del resto se mira solo remitente, asunto y a qué mensaje responde. Las personas nuevas entran por el formulario.

En la cuenta de Google activá la verificación en dos pasos, creá una contraseña de aplicación y cargala en `MAIL_PASS`. En Workspace, el administrador puede tenerlas deshabilitadas.

Al responder por mail se pueden adjuntar imágenes y PDF, hasta 10 archivos y 15 MB por mensaje.

### Instagram
Hace falta una cuenta profesional, una app en Meta for Developers con `instagram_business_basic` e `instagram_business_manage_messages`, y el CRM publicado con https. Webhook: `/webhook/instagram`, campo `messages`. Para recibir mensajes reales la app tiene que estar publicada. Instagram permite responder hasta 24 horas después del último mensaje del cliente.

### WhatsApp
Usa la API oficial (Cloud API) y un número dedicado. Webhook: `/webhook/whatsapp`, campo `messages`.

## Publicarlo

Tiene que correr en un servidor que esté siempre encendido, detrás de un proxy con https. GitHub Pages solo sirve la demo.

**En Render:** New > Blueprint, elegir este repositorio y cargar las claves que pide (`render.yaml` ya trae el resto). El enlace para crear el primer usuario aparece en Logs. El dominio propio se agrega en Settings > Custom Domains y se pone igual en `URL_PUBLICA`.

Cada día se guarda una copia completa de la base en `data/real/copias` (las últimas 14). Los datos quedan en `data/`: hacé copias de seguridad de esa carpeta y no la subas al repositorio.

## Desarrollo

`npm test` corre las pruebas, `npm run demo` abre la demo local y `npm run demo:web` regenera `docs/`.
