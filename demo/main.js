// Demo en el navegador: misma lógica que el servidor (lib/core.js), sin red y con datos inventados.
import load from 'sql.js/dist/sql-wasm.js';
import { init } from './sqlite.js';
import { openDb } from '../lib/db.js';
import { createCore } from '../lib/core.js';
import { seed, simulate, mailsDemo } from '../lib/seed.js';
import { toXlsx } from '../lib/excel.js';
let core, me, db, n = 0; const archivos = new Map(); const subs = [], clock = { off: 0 };
const ready = (async () => {
  await init(load, 'sql-wasm.wasm');
  db = openDb(':memory:');
  for (const [name, admin] of [['Diego', 1], ['Mateo', 0], ['Fede', 0]]) db.run('INSERT INTO users(name,email,pass,admin) VALUES(?,?,?,?)', name, `${name.toLowerCase()}@demo.example`, 'x', admin);
  const fake = d => ({ state: { status: 'conectado', detail: d }, ready: () => true, notice: async () => {}, send: async () => `out-${n++}` });
  const connectors = { mail: fake('Simulado en la demo'), instagram: fake('Simulado en la demo'), whatsapp: fake('Simulado en la demo') };
  core = createCore(db, { connectors, notify: () => subs.forEach(f => f()), now: () => Date.now() - clock.off, guardar: (id, f) => archivos.set(id, URL.createObjectURL(new Blob([f.content], { type: f.mime }))) });
  core.channels = Object.fromEntries(Object.entries(connectors).map(([k, c]) => [k, c.state]));
  core.channels.web = { status: 'conectado', detail: 'Simulado en la demo' };
  const u = db.all('SELECT * FROM users'); me = u[0]; seed(core, u, clock);
})();
const R = [
  ['GET', 'me', () => ({ user: { id: me.id, name: me.name, admin: true }, demo: true })],
  ['GET', 'tickets', (_, b, q) => ({ tickets: core.list({ view: q.get('view'), channel: q.get('channel'), q: q.get('q'), me: me.id }), counts: core.counts(me.id) })],
  ['GET', 'tickets/:', id => core.detail(id)], ['PATCH', 'tickets/:', (id, b) => core.update(id, me, b)], ['POST', 'tickets/:/reply', (id, b) => core.reply(id, me, b)],
  ['GET', 'tags', () => core.tags()], ['GET', 'customers', (_, b, q) => core.customers(q.get('q'))], ['GET', 'customers/:', id => core.customerDetail(id)], ['GET', 'customers/:/timeline', id => core.timeline(id)],
  ['GET', 'customers/:/mails', async id => ({ direcciones: core.correos(id), mails: await mailsDemo.historial(core.correos(id)) })], ['GET', 'customers/:/mails/:', (id, b, q, n) => mailsDemo.leer(core.correos(id), n)],
  ['PATCH', 'customers/:', (id, b) => core.editCustomer(id, b)], ['POST', 'customers/:/doc', (id, b) => core.setDoc(id, b.doc, me, b.confirm === true)],
  ['DELETE', 'tickets/:', id => core.purge(id)], ['GET', 'auto', () => core.auto()], ['PATCH', 'auto', (_, b) => core.setAuto(b)], ['GET', 'excel', () => toXlsx(core.rows())],
  ['POST', 'identities/:/unlink', id => core.unlink(id, me)], ['POST', 'identities/:/dismiss', (id, b) => core.dismissHit(id, b.cuit)],
  ['GET', 'users', () => db.all('SELECT id,name,email,admin,active FROM users ORDER BY name')], ['GET', 'channels', () => core.channels],
  ['POST', 'demo', () => simulate(core)],
];
window.KLAB_DEMO = {
  listen: f => subs.push(f),
  archivo: id => archivos.get(db.get('SELECT file FROM attachments WHERE id=?', id)?.file) ?? '#',
  async api(method, url, body) {
    await ready; const [p, q] = url.split('?'), id = Number(/\/(\d+)/.exec(p)?.[1]), key = p.replace(/\/\d+/g, '/:'), n2 = Number(/\/\d+\/\w+\/(\d+)/.exec(p)?.[1]);
    const r = R.find(x => x[0] === method && x[1] === key); if (!r) throw new Error('No disponible en la demo');
    try { return structuredClone(await r[2](id, body, new URLSearchParams(q), n2) ?? { ok: true }); } catch (e) { throw Object.assign(new Error(e.message), e.extra); }
  },
};
