// Datos inventados para la demo: ninguna persona, empresa ni CUIT corresponde a un cliente real.
import { digit } from './cuit.js';
export const fakeCuit = (p, n) => { for (;; n++) { const t = p + String(n).padStart(8, '0'), d = digit(t); if (d !== null) return t + d; } };
// clock.off corre el reloj para que cada cambio quede en su momento.
export function seed(core, users, clock) {
  core.setAuto({ on: false });
  const H = 36e5, n = Date.now(), c1 = fakeCuit('30', 11), c2 = fakeCuit('27', 22), c3 = fakeCuit('30', 33);
  const f = c => `${c.slice(0, 2)}-${c.slice(2, 10)}-${c[10]}`;
  let k = 0; const inn = (channel, externalId, handle, display, body, h, subject, bulk) => (clock.off = (h - 0.05) * H, core.inbound({ channel, externalId, handle, display, body, subject, bulk, at: n - h * H, extId: `demo-${k++}` }));
  const out = (t, u, body, h, kind = 'out') => (clock.off = (h - 0.05) * H, core.db.run('INSERT INTO messages(ticket_id,kind,user_id,body,ext_id,created) VALUES(?,?,?,?,?,?)', t, kind, u.id, body, `demo-${k++}`, n - h * H));
  const [a, b] = users;
  const t1 = inn('mail', 'federico@ferreterialuna.example', 'federico@ferreterialuna.example', 'Federico Luna', `Hola, ¿cómo están?\n\nNecesitamos una web con catálogo para la ferretería. Son unos 400 productos y queremos que se pueda pedir por WhatsApp.\n\nLes paso los datos para el presupuesto:\nFerretería Luna SRL\nCUIT ${f(c1)}\n\nSaludos,\nFederico`, 76, 'Presupuesto para web con catálogo').ticketId;
  core.setDoc(core.detail(t1).ticket.customer_id, c1, a); core.editCustomer(core.detail(t1).ticket.customer_id, { company: 'Ferretería Luna SRL', notes: 'Prefiere que lo llamen por la mañana.' });
  out(t1, a, 'Hola Federico, gracias por escribirnos. Te armamos la propuesta y te la mandamos mañana.', 74); out(t1, b, 'Ojo: pide integración con su lista de precios en Excel.', 73, 'nota');
  out(t1, a, 'Te adjunto el alcance por acá: catálogo, buscador y pedido por WhatsApp.', 50); core.update(t1, a, { assignee_id: a.id, status: 'resuelto', read: true });
  const t2 = inn('instagram', 'demo-ig-1', '@fede.luna.demo', 'Fede', 'Buenas! Soy Fede de la ferretería, les escribo por acá que es más rápido', 2.2).ticketId;
  inn('instagram', 'demo-ig-1', '@fede.luna.demo', 'Fede', `El CUIT es ${f(c1)}. Quería saber si llegan a sumar el buscador por marca`, 2.1); core.update(t2, a, { priority: 'alta' });
  const t3 = inn('whatsapp', '5490000000001', '+54 9 000 000-0001', 'Federico L.', 'Hola, consulta: la web nueva se va a ver bien en el celular?', 5).ticketId; core.update(t3, b, { assignee_id: b.id });
  const t4 = inn('mail', 'paula@estudiosur.example', 'paula@estudiosur.example', 'Paula Ríos', 'Buen día. Desde ayer no nos llegan los formularios de contacto del sitio. ¿Lo pueden revisar? Estamos perdiendo consultas.', 1.1, 'No llegan los formularios de la web').ticketId;
  core.setDoc(core.detail(t4).ticket.customer_id, c2, b); core.editCustomer(core.detail(t4).ticket.customer_id, { company: 'Estudio Sur' }); core.update(t4, b, { priority: 'urgente', assignee_id: a.id });
  const t5 = inn('instagram', 'demo-ig-2', '@pastas.nonna.demo', 'Pastas de la Nonna', 'Hola! Vi el video del drone, ¿hacen eso para restaurantes? Cuánto sale?', 0.4).ticketId;
  const t6 = inn('mail', 'compras@distnorte.example', 'compras@distnorte.example', 'Marcos Vega', 'Hola, ¿tienen novedades del cotizador? Quedamos en ver una demo esta semana.', 27, 'Demo del cotizador').ticketId;
  core.setDoc(core.detail(t6).ticket.customer_id, c3, a); core.editCustomer(core.detail(t6).ticket.customer_id, { company: 'Distribuidora Norte SA' });
  out(t6, b, 'Hola Marcos, ¿te sirve el martes a las 11?', 25); core.update(t6, b, { assignee_id: b.id, status: 'pendiente', read: true });
  inn('mail', 'novedades@boletin.example', 'novedades@boletin.example', 'Boletín semanal', 'Las novedades de esta semana…', 9, 'Tu resumen semanal', true);
  clock.off = 0;
  for (const [t, area] of [[t1, 'ventas'], [t2, 'ventas'], [t4, 'soporte'], [t6, 'ventas']]) core.update(t, a, { area });
  for (const [t, tags] of [[t1, ['Tienda online', 'Presupuesto']], [t2, ['Tienda online']], [t3, ['Sitio web']], [t4, ['Sitio web', 'Error']], [t5, ['Sitio web con video de drone']], [t6, ['Automatización e IA', 'Demo']]]) core.update(t, a, { tags });
  core.setAuto({ on: true });
}
// Dos conversaciones de ejemplo, de a un mensaje por toque: soporte (opción 2) y después ventas (opción 1).
let step = 0;
export function simulate(core) {
  const c = fakeCuit('27', 22), p = ['demo-ig-9', '@pau.estudiosur.demo', 'Pau'], v = ['demo-ig-10', '@vivero.demo', 'Vivero'];
  const S = [[p, 'Hola, buenas tardes'], [p, '2'], [p, `Nombre: Paula\nEmpresa: Estudio Sur\nCUIT/CUIL: ${c.slice(0, 2)}-${c.slice(2, 10)}-${c[10]}\nMail: paula@estudiosur.example\nTeléfono: 100 000-0002\nProblema o consulta: El formulario de la web da error desde el celular`],
    [v, 'Hola!'], [v, '1'], [v, 'Nombre: Carla Medina\nEmpresa: Vivero Los Aromos\nDNI: 1.111.222\nMail: carla@losaromos.example\nProblema o consulta: Necesito una app para tomar pedidos']];
  const [w, body] = S[step % S.length];
  return { ticketId: core.inbound({ channel: 'instagram', externalId: `${w[0]}-${step / S.length | 0}`, handle: w[1], display: w[2], body, extId: `sim-${step++}` }).ticketId };
}

// Mails inventados para mostrar el historial en la demo.
const EJ = [['Consulta por el sistema de turnos', 0, 40, 'Hola, ¿cómo están? Queríamos saber si el sistema de turnos se puede conectar con nuestra agenda.\n\n¡Gracias!'], ['Re: Consulta por el sistema de turnos', 1, 39, 'Hola, sí, se puede conectar. ¿Les queda bien una llamada esta semana para ver los detalles?\n\nEquipo de Klab Soft'], ['Propuesta', 1, 33, 'Hola, te adjuntamos la propuesta que vimos en la llamada.\n\nEquipo de Klab Soft']];
export const mailsDemo = {
  historial: async l => l.length ? EJ.map(([subject, n, d], i) => ({ uid: i + 1, subject, nuestro: !!n, de: n ? 'Klab Soft' : l[0], at: Date.now() - d * 864e5 })).reverse() : [],
  leer: async (l, uid) => EJ[uid - 1] ? { body: EJ[uid - 1][3], files: uid === 3 ? ['Propuesta.pdf'] : [] } : null,
};
