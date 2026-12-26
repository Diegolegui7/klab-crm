import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDb } from '../lib/db.js';
import { createCore } from '../lib/core.js';
import { normCuit, findCuits } from '../lib/cuit.js';
import { fakeCuit } from '../lib/seed.js';
import { validSignature } from '../lib/meta.js';

function setup(con = {}) {
  const db = openDb(':memory:');
  db.run("INSERT INTO users(name,email,pass) VALUES('Ana','a@a.a','x')");
  const clock = { t: 1e12 };
  const sent = [];
  const ok = { ready: () => true, send: async m => { sent.push(m); return 'out' + sent.length; } };
  const core = createCore(db, { connectors: { mail: ok, instagram: ok, ...con }, now: () => clock.t, ownCuit: fakeCuit('30', 999) });
  let k = 0;
  const msg = (channel, who, body, o = {}) => core.inbound({ channel, externalId: who, handle: who, display: who, body, extId: 'm' + k++, at: clock.t, ...o });
  return { db, core, clock, sent, msg, u: db.get('SELECT * FROM users') };
}
const C = fakeCuit('30', 11);

test('CUIT: valida dígito y encuentra solo en texto nuevo', () => {
  assert.equal(normCuit(C), C);
  assert.equal(normCuit(C.slice(0, 10) + ((+C[10] + 1) % 10)), null);
  assert.deepEqual(findCuits(`mi cuit es ${C.slice(0, 2)}-${C.slice(2, 10)}-${C[10]}`), [C]);
  assert.deepEqual(findCuits(`hola\nEl lun, 1 ene 2026 a las 10:00, Klab escribió:\n> ${C}`), []);
  assert.deepEqual(findCuits('tel 5491122334455667'), []);
});
test('no duplica mensajes repetidos y agrupa el chat en un ticket', () => {
  const { core, msg } = setup();
  const a = msg('instagram', 'fede', 'hola', { extId: 'x' });
  assert.equal(msg('instagram', 'fede', 'hola', { extId: 'x' }), null);
  assert.equal(msg('instagram', 'fede', 'otra').ticketId, a.ticketId);
  assert.equal(core.detail(a.ticketId).messages.length, 2);
});
test('mismo CUIT vincula canales, y se puede deshacer', () => {
  const { core, msg, u, db } = setup();
  const a = core.detail(msg('instagram', 'fede', 'hola').ticketId), b = core.detail(msg('whatsapp', '549', `cuit ${C}`).ticketId);
  assert.equal(b.customer.hits[0].cuit, C);
  core.setCuit(a.customer.id, C, u);
  assert.throws(() => core.setCuit(b.customer.id, C, u), e => e.code === 409 && e.extra.conflict.id === a.customer.id);
  assert.equal(core.setCuit(b.customer.id, C, u, true).customerId, a.customer.id);
  const c = core.customerDetail(a.customer.id);
  assert.equal(c.identities.length, 2); assert.equal(c.tickets.length, 2); assert.equal(c.hits.length, 0);
  assert.equal(msg('whatsapp', '549', 'sigo').ticketId, b.ticket.id);
  const n = core.unlink(b.ticket.identity.id, u).customerId;
  assert.equal(core.customerDetail(n).tickets[0].id, b.ticket.id);
  assert.equal(db.get('SELECT COUNT(*) n FROM messages').n, 3);
});
test('no une fichas con CUIT distintos', () => {
  const { core, msg, u } = setup();
  const a = core.detail(msg('mail', 'a', '1').ticketId).customer.id, b = core.detail(msg('mail', 'b', '2').ticketId).customer.id;
  core.setCuit(a, C, u); core.setCuit(b, fakeCuit('27', 5), u);
  assert.throws(() => core.setCuit(b, C, u, true), /otro CUIT/);
});
test('mail: sigue el hilo y no deja entrar al ticket de otro con [#n]', () => {
  const { msg } = setup();
  const a = msg('mail', 'a', 'x', { extId: '<1>' }).ticketId;
  assert.equal(msg('mail', 'a', 'y', { refs: ['<1>'] }).ticketId, a);
  assert.equal(msg('mail', 'a', 'z', { subject: `Re: [#${a}]` }).ticketId, a);
  assert.notEqual(msg('mail', 'otro', 'z', { subject: `Re: [#${a}]` }).ticketId, a);
});
test('resuelto se reabre; cerrado abre uno nuevo; queda en el historial', () => {
  const { core, msg, u } = setup();
  const a = msg('instagram', 'f', 'x').ticketId;
  core.update(a, u, { status: 'resuelto' }); msg('instagram', 'f', 'y');
  assert.equal(core.detail(a).ticket.status, 'abierto');
  assert.ok(core.detail(a).events.length >= 3);
  core.update(a, u, { status: 'cerrado' });
  assert.notEqual(msg('instagram', 'f', 'z').ticketId, a);
});
test('responder: envía, asigna, respeta 24 h y registra errores', async () => {
  const { core, msg, u, clock, sent } = setup();
  const a = msg('instagram', 'f', 'x').ticketId;
  await core.reply(a, u, { body: 'hola', status: 'pendiente' });
  assert.equal(sent[0].to, 'f');
  const d = core.detail(a); assert.equal(d.ticket.status, 'pendiente'); assert.equal(d.ticket.assignee_id, u.id);
  assert.equal(core.outboundEcho({ channel: 'instagram', externalId: 'f', body: 'hola', extId: 'out1' }), null);
  await core.reply(a, u, { body: 'interna', note: true }); assert.equal(sent.length, 1);
  clock.t += 25 * 36e5; await assert.rejects(core.reply(a, u, { body: 'tarde' }), /24 h/);
  const s = setup({ mail: { ready: () => true, send: async () => { throw new Error('caído'); } } });
  const t = s.msg('mail', 'f', 'x').ticketId;
  await assert.rejects(s.core.reply(t, s.u, { body: 'h' }), /caído/);
  assert.equal(s.core.detail(t).messages[1].status, 'error');
});
test('eco que llega antes que la respuesta de Meta no duplica', async () => {
  let core; const s = setup({ instagram: { ready: () => true, send: async () => { core.outboundEcho({ channel: 'instagram', externalId: 'f', body: 'hola', extId: 'mid9' }); return 'mid9'; } } });
  core = s.core; const t = s.msg('instagram', 'f', 'x').ticketId;
  await core.reply(t, s.u, { body: 'hola' });
  assert.equal(core.detail(t).messages.length, 2);
});
test('buscador y firma del webhook', () => {
  const { core, msg, u } = setup();
  const t = msg('mail', 'juan@x', 'tengo 100% de dudas').ticketId; core.setCuit(core.detail(t).customer.id, C, u);
  for (const q of [C, 'juan', '100%', `#${t}`]) assert.equal(core.list({ view: 'todos', q }).length, 1, q);
  assert.equal(core.list({ view: 'todos', q: 'zzz' }).length, 0);
  const raw = Buffer.from('{}'), sig = 'sha256=' + crypto.createHmac('sha256', 's').update(raw).digest('hex');
  assert.ok(validSignature(raw, sig, 's')); assert.ok(!validSignature(raw, sig, 'otro')); assert.ok(!validSignature(raw, sig, ''));
});
