// Demo en el navegador: misma lógica que el servidor (lib/core.js), sin red y con datos inventados.
import load from 'sql.js/dist/sql-wasm.js';
import { init } from './sqlite.js';
import { openDb } from '../lib/db.js';
import { createCore } from '../lib/core.js';
import { seed } from '../lib/seed.js';
let core, me, db, n = 0; const subs = [], clock = { off: 0 };
const ready = (async () => {
  await init(load, 'sql-wasm.wasm');
  db = openDb(':memory:');
  for (const [name, admin] of [['Diego', 1], ['Mateo', 0], ['Fede', 0]]) db.run('INSERT INTO users(name,email,pass,admin) VALUES(?,?,?,?)', name, `${name.toLowerCase()}@demo.example`, 'x', admin);
  const fake = d => ({ state: { status: 'conectado', detail: d }, ready: () => true, send: async () => `out-${n++}` });
  const connectors = { mail: fake('Simulado en la demo'), instagram: fake('Simulado en la demo'), whatsapp: fake('Simulado en la demo') };
  core = createCore(db, { connectors, notify: () => subs.forEach(f => f()), now: () => Date.now() - clock.off });
  core.channels = Object.fromEntries(Object.entries(connectors).map(([k, c]) => [k, c.state]));
  const u = db.all('SELECT * FROM users'); me = u[0]; seed(core, u, clock);
})();
const R = [
  ['GET', 'me', () => ({ user: { id: me.id, name: me.name, admin: true }, demo: true })],
  ['GET', 'tickets', (_, b, q) => ({ tickets: core.list({ view: q.get('view'), channel: q.get('channel'), q: q.get('q'), me: me.id }), counts: core.counts(me.id) })],
  ['GET', 'tickets/:', id => core.detail(id)], ['PATCH', 'tickets/:', (id, b) => core.update(id, me, b)], ['POST', 'tickets/:/reply', (id, b) => core.reply(id, me, b)],
  ['GET', 'customers', (_, b, q) => core.customers(q.get('q'))], ['GET', 'customers/:', id => core.customerDetail(id)], ['GET', 'customers/:/timeline', id => core.timeline(id)],
  ['PATCH', 'customers/:', (id, b) => core.editCustomer(id, b)], ['POST', 'customers/:/cuit', (id, b) => core.setCuit(id, b.cuit, me, b.confirm === true)],
  ['POST', 'identities/:/unlink', id => core.unlink(id, me)], ['POST', 'identities/:/dismiss', (id, b) => core.dismissHit(id, b.cuit)],
  ['GET', 'users', () => db.all('SELECT id,name,email,admin,active FROM users ORDER BY name')], ['GET', 'channels', () => core.channels],
  ['POST', 'demo', () => core.inbound({ channel: 'instagram', externalId: 'demo-ig-2', handle: '@pastas.nonna.demo', display: 'Pastas de la Nonna', body: ['Ah, y otra cosa: ¿pueden venir un sábado a filmar?', '¿Me pasan un ejemplo de algo que hayan hecho?', 'Genial, quedo atenta'][n % 3], extId: `live-${n++}` })],
];
window.KLAB_DEMO = {
  listen: f => subs.push(f),
  async api(method, url, body) {
    await ready; const [p, q] = url.split('?'), id = Number(/\/(\d+)/.exec(p)?.[1]), key = p.replace(/\/\d+/, '/:');
    const r = R.find(x => x[0] === method && x[1] === key); if (!r) throw new Error('No disponible en la demo');
    try { return structuredClone(await r[2](id, body, new URLSearchParams(q)) ?? { ok: true }); } catch (e) { throw Object.assign(new Error(e.message), e.extra); }
  },
};
