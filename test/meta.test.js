import test from 'node:test';
import assert from 'node:assert/strict';
import { createMeta } from '../lib/meta.js';

// Meta simulado: no sale nada a internet.
async function conectar(env, resp) {
  const pedidos = [], antes = globalThis.fetch, m = new Map();
  globalThis.fetch = async (u, o = {}) => { u = String(u); pedidos.push(`${o.method ?? 'GET'} ${u.split('?')[0]}`); const j = resp(u, o); return new Response(JSON.stringify(j), { status: j.error ? 400 : 200 }); };
  const meta = createMeta({ IG_APP_SECRET: 's', META_VERSION: 'v1', ...env }, { get: k => m.get(k), set: (k, v) => m.set(k, v) }, () => {});
  meta.start({ db: { get: () => undefined } });
  for (let i = 0; i < 50 && meta.ig.state.status === 'conectando'; i++) await new Promise(r => setTimeout(r, 5));
  return { meta, pedidos, fin: () => { globalThis.fetch = antes; } };
}
test('instagram: clave de inicio unificado, por graph.facebook.com y con el id de la cuenta', async () => {
  const x = await conectar({ IG_TOKEN: 'EAAx' }, u => u.includes('assigned') ? { data: [{ id: '178' }] } : u.includes('fields=username') ? { username: 'klab.soft' } : u.includes('/messages') ? { message_id: 'm1' } : { success: true });
  try {
    assert.equal(x.meta.ig.state.status, 'conectado'); assert.equal(x.meta.ig.state.detail, '@klab.soft');
    assert.equal(await x.meta.ig.send({ to: '9', body: 'hola' }), 'm1');
    assert.deepEqual(x.pedidos.slice(-2), ['POST https://graph.facebook.com/v1/178/subscribed_apps', 'POST https://graph.facebook.com/v1/178/messages']);
    assert.ok(x.pedidos.every(p => !p.includes('graph.instagram.com')));
  } finally { x.fin(); }
});
test('instagram: sin cuenta asignada lo dice claro', async () => {
  const x = await conectar({ IG_TOKEN: 'EAAx' }, () => ({ data: [] }));
  try { assert.equal(x.meta.ig.state.status, 'error'); assert.match(x.meta.ig.state.detail, /ninguna cuenta/); assert.equal(x.meta.ig.ready(), false); } finally { x.fin(); }
});
test('instagram: la clave directa sigue yendo por graph.instagram.com', async () => {
  const x = await conectar({ IG_TOKEN: 'IGAAx' }, u => u.includes('/messages') ? { message_id: 'm2' } : { username: 'klab.soft', access_token: 'IGAAy' });
  try { assert.equal(await x.meta.ig.send({ to: '9', body: 'hola' }), 'm2'); assert.ok(x.pedidos.every(p => p.includes('graph.instagram.com'))); } finally { x.fin(); }
});
