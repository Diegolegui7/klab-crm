import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDb } from '../lib/db.js';
import { createCore, normTel } from '../lib/core.js';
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
  const { core, msg } = setup(); core.setAuto({ on: false });
  const a = msg('instagram', 'fede', 'hola', { extId: 'x' });
  assert.equal(msg('instagram', 'fede', 'hola', { extId: 'x' }), null);
  assert.equal(msg('instagram', 'fede', 'otra').ticketId, a.ticketId);
  assert.equal(core.detail(a.ticketId).messages.length, 2);
});
test('un CUIT ajeno no une solo: lo une el equipo, y se puede deshacer', () => {
  const { core, msg, u, db } = setup();
  const a = core.detail(msg('mail', 'fede', 'hola').ticketId); core.setDoc(a.customer.id, C, u);
  const t = msg('whatsapp', '549', `cuit ${C}`).ticketId, p = core.detail(t).customer;
  assert.notEqual(p.id, a.customer.id); assert.equal(p.cuit, null); assert.equal(p.identities.length, 1); assert.equal(p.hits[0].other_id, a.customer.id);
  core.setDoc(p.id, C, u, true); const b = core.detail(t);
  assert.equal(b.customer.id, a.customer.id); assert.equal(b.customer.identities.length, 2); assert.equal(b.customer.tickets.length, 2);
  assert.equal(msg('whatsapp', '549', 'sigo').ticketId, t);
  const n = core.unlink(b.ticket.identity.id, u).customerId;
  assert.equal(core.customerDetail(n).tickets[0].id, t); assert.equal(db.get('SELECT COUNT(*) n FROM messages').n, 3);
});
test('vincula por DNI, también con el CUIT personal que lo contiene', () => {
  const { core, msg, u } = setup(), P = fakeCuit('27', 30111222), D = P.slice(2, 10);
  const a = core.detail(msg('mail', 'pau', `CUIT ${P}`).ticketId).customer; assert.equal(a.dni, D);
  const b = core.detail(msg('instagram', 'pau2', `mi dni es ${D.replace(/(..)(...)(...)/, '$1.$2.$3')}`).ticketId).customer;
  assert.notEqual(b.id, a.id); assert.equal(b.hits[0].other_id, a.id); assert.equal(core.setDoc(b.id, D, u, true).customerId, a.id);
  assert.equal(core.detail(msg('mail', 'otro', 'llamame al 30111222').ticketId).customer.dni, null);
});
test('documento en conflicto o ambiguo: no toca nada y lo deja a una persona', () => {
  const { core, msg, u } = setup(), C2 = fakeCuit('30', 70);
  const t = msg('mail', 'a', `cuit ${C}`).ticketId; msg('mail', 'a', `cuit ${C2}`, { subject: `[#${t}]` });
  const d = core.detail(t).customer; assert.equal(d.cuit, C); assert.equal(d.hits.length, 1);
  assert.equal(core.detail(msg('mail', 'b', `${C} y ${C2}`).ticketId).customer.cuit, null);
  const e = core.detail(msg('mail', 'z', 'x').ticketId).customer.id;
  assert.throws(() => core.setDoc(e, C, u), x => x.code === 409 && !!x.extra.conflict);
});
test('menú: una sola vez, clasifica, pide documento y agradece', async () => {
  const { core, msg, sent } = setup();
  const m = async (w, b) => { const r = msg('instagram', w, b); await r.auto; return r.ticketId; };
  const t = await m('f', 'hola'); assert.match(sent[0].body, /1\. .*\n2\. /);
  await m('f', 'estan?'); assert.equal(sent.length, 1); assert.equal(core.detail(t).ticket.area, 'sin');
  await m('f', '2'); assert.equal(core.detail(t).ticket.area, 'soporte'); assert.match(sent[1].body, /CUIT.*DNI/);
  await m('f', '30.111.222'); assert.equal(core.detail(t).customer.dni, '30111222'); assert.match(sent[2].body, /contanos/);
  await m('f', 'gracias'); assert.equal(sent.length, 3);
  await m('f', 'No anda el mail'); assert.match(sent[3].body, /registramos/); assert.equal(core.detail(t).ticket.avisado, null); assert.equal(core.detail(t).ticket.subject, 'No anda el mail'); assert.equal(core.rows()[0].consulta, 'No anda el mail');
  await m('f', '1'); assert.equal(sent.length, 4);
  const v = await m('g', 'buenas'); await m('g', '1'); assert.equal(core.detail(v).ticket.area, 'ventas'); assert.match(sent[5].body, /Mail:/);
  await m('g', 'Quiero una web'); assert.match(sent[6].body, /falta/); await m('g', 'después te lo paso'); assert.equal(sent.length, 7);
  await m('g', 'dni 30.222.333'); assert.match(sent[7].body, /registramos/); assert.match(core.rows()[0].consulta, /Quiero una web/);
  const z = await m('z', 'hola'); await m('z', '1\nNombre: Ana Paz\nEmpresa: Sur SA\nCUIT/CUIL:\nDNI: 30.333.444\nMail:\nTeléfono:\nProblema o consulta: una app'); assert.equal(sent.length, 10); assert.match(sent[9].body, /mail o un tel/);
  const d = core.detail(z); assert.deepEqual([d.customer.name, d.customer.company, d.customer.dni, d.ticket.subject], ['Ana Paz', 'Sur SA', '30333444', 'una app']);
  core.setAuto({ on: false }); await m('h', 'hola'); assert.equal(sent.length, 10);
  assert.equal(msg('mail', 'q', 'hola').say, null);
});
test('eliminar, restaurar y borrar para siempre', () => {
  const { core, msg, u, db } = setup(), t = msg('mail', 'a', 'x').ticketId;
  assert.throws(() => core.purge(t), /Primero/);
  core.update(t, u, { deleted: true }); assert.equal(core.list({ q: 'x' }).length, 0); assert.equal(core.list({ view: 'papelera' }).length, 1); assert.equal(core.rows().length, 0);
  assert.notEqual(msg('mail', 'a', 'y', { subject: `[#${t}]` }).ticketId, t);
  core.update(t, u, { deleted: false }); assert.equal(core.rows().length, 2);
  core.update(t, u, { deleted: true }); core.purge(t); assert.equal(db.get('SELECT COUNT(*) n FROM messages').n, 1);
});
test('no une fichas con CUIT distintos', () => {
  const { core, msg, u } = setup();
  const a = core.detail(msg('mail', 'a', '1').ticketId).customer.id, b = core.detail(msg('mail', 'b', '2').ticketId).customer.id;
  core.setDoc(a, C, u); core.setDoc(b, fakeCuit('27', 5), u);
  assert.throws(() => core.setDoc(b, C, u, true), /CUIT distintos|choca|ya es/);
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
  const { core, msg, u, clock, sent } = setup(); core.setAuto({ on: false });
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
  core = s.core; core.setAuto({ on: false }); const t = s.msg('instagram', 'f', 'x').ticketId;
  await core.reply(t, s.u, { body: 'hola' });
  assert.equal(core.detail(t).messages.length, 2);
});
test('buscador y firma del webhook', () => {
  const { core, msg, u } = setup();
  const t = msg('mail', 'juan@x', 'tengo 100% de dudas').ticketId; core.setDoc(core.detail(t).customer.id, C, u);
  for (const q of [C, 'juan', '100%', `#${t}`]) assert.equal(core.list({ view: 'todos', q }).length, 1, q);
  assert.equal(core.list({ view: 'todos', q: 'zzz' }).length, 0);
  const raw = Buffer.from('{}'), sig = 'sha256=' + crypto.createHmac('sha256', 's').update(raw).digest('hex');
  assert.ok(validSignature(raw, sig, 's')); assert.ok(!validSignature(raw, sig, 'otro')); assert.ok(!validSignature(raw, sig, ''));
});

test('plantilla completa: guarda contacto, une por CUIT con DNI y avisa una vez por mail y WhatsApp', async () => {
  const av = [], con = k => ({ ready: () => true, send: async () => null, notice: async m => { av.push([k, m.to, m.body]); } });
  const { core, msg, u } = setup({ mail: con('mail'), whatsapp: con('wa') });
  const go = async (w, ...b) => { let r; for (const x of b) { r = msg('instagram', w, x); await r.auto; } return core.detail(r.ticketId); };
  const T = (c, d, m, p) => `Nombre: Ana\nEmpresa: Sur\nCUIT/CUIL: ${c}\nDNI: ${d}\nMail: ${m}\nTeléfono: ${p}\nProblema o consulta: no llegan los formularios`;
  const a = await go('a', 'hola', '2', T(C, '30.111.222', 'Ana@Sur.example', '0351 555-1234'));
  assert.deepEqual([a.customer.cuit, a.customer.dni, a.customer.email, a.customer.phone, a.customer.hits.length], [C, '30111222', 'ana@sur.example', '5493515551234', 0]);
  assert.equal(a.ticket.subject, 'no llegan los formularios'); assert.deepEqual(av.map(x => x.slice(0, 2)).sort(), [['mail', 'ana@sur.example'], ['wa', '5493515551234']]);
  assert.match(av[0][2], new RegExp(`caso es ${a.ticket.id}\\.`)); assert.doesNotMatch(av[0][2], /Ana|formularios/);
  await go('a', 'gracias'); assert.equal(av.length, 2);
  await go('b', 'hola', '1', T('', '30.222.333', 'ana@sur.example', '')); assert.equal(av.length, 2); // misma dirección, mismo día
  // otra cuenta con el mismo CUIT no pisa el contacto de la ficha
  const o = await go('z', 'hola', '2', T(C, '', 'otro@x.example', '')); assert.notEqual(o.customer.id, a.customer.id); assert.equal(core.customerDetail(a.customer.id).email, 'ana@sur.example'); assert.equal(core.rows()[0].email, 'otro@x.example');
  core.setDoc(o.customer.id, C, u, true); assert.equal(core.customerDetail(a.customer.id).email, 'ana@sur.example');
});
test('si el aviso no puede salir, queda anotado y el caso se registra igual', async () => {
  const { core, msg } = setup(); let r;
  for (const b of ['hola', '1', 'dni 30111222, mail ana@sur.example, necesito una web']) { r = msg('instagram', 'a', b); await r.auto; }
  const d = core.detail(r.ticketId); assert.ok(d.events.some(e => /No salió el aviso por mail/.test(e.text))); assert.match(d.ticket.consulta, /necesito una web/);
});
test('teléfonos', () => {
  for (const [v, e] of [['0351 555-1234', '5493515551234'], ['+54 9 351 555 1234', '5493515551234'], ['3515551234', '5493515551234'], ['+1 202 555 0100', '12025550100'], ['555-1234', null], ['', null]]) assert.equal(normTel(v), e);
});
const F = o => ({ id: crypto.randomUUID(), area: 'soporte', nombre: 'Ana Paz', empresa: 'Sur', documento: C, mail: 'Ana@Sur.example', telefono: '11 2345-6789', consulta: 'La web no abre', de: 'instagram', ...o });
test('formulario: crea el caso completo y no se duplica', async () => {
  const { core } = setup(), p = F(), r = core.form(p), d = core.detail(r.caso); await r.aviso;
  assert.equal(d.ticket.channel, 'web'); assert.equal(d.ticket.area, 'soporte'); assert.equal(d.customer.cuit, C); assert.equal(d.customer.company, 'Sur');
  assert.equal(d.ticket.email, 'ana@sur.example'); assert.equal(d.ticket.phone, '5491123456789');
  assert.equal(core.form(p).caso, r.caso); assert.equal(core.list({}).length, 1);
  const x = core.rows()[0]; assert.equal(x.consulta, 'La web no abre'); assert.equal(x.name, 'Ana Paz');
});
test('formulario: valida y dice qué campo corregir', () => {
  const { core } = setup();
  for (const [o, campo] of [[{ area: 'x' }, 'area'], [{ nombre: '' }, 'nombre'], [{ documento: '123' }, 'documento'], [{ mail: '', telefono: '' }, 'mail'], [{ mail: 'ana@' }, 'mail'], [{ telefono: '123' }, 'telefono'], [{ consulta: '' }, 'consulta']])
    assert.throws(() => core.form(F(o)), e => e.code === 400 && e.extra.campo === campo);
  assert.equal(core.list({}).length, 0); assert.throws(() => core.form(null), e => e.code === 400);
});
test('formulario: desde la web el documento es opcional, pero si lo ponen tiene que estar bien', async () => {
  const { core, sent } = setup(), r = core.form(F({ documento: '', area: 'ventas', de: 'web' })), d = core.detail(r.caso); await r.aviso;
  assert.equal(d.customer.cuit, null); assert.equal(d.customer.dni, null); assert.equal(d.ticket.area, 'ventas'); assert.equal(d.ticket.email, 'ana@sur.example');
  assert.ok(sent.length <= 1);
  assert.throws(() => core.form(F({ documento: '123', de: 'web' })), e => e.extra.campo === 'documento');
  assert.throws(() => core.form(F({ documento: '' })), e => e.extra.campo === 'documento');
});
test('formulario: con el CUIT de otro queda separado, y lo une el equipo', async () => {
  const { core, msg, u } = setup(), a = core.detail(msg('mail', 'dueño', 'hola').ticketId).customer; core.setDoc(a.id, C, u);
  const r = core.form(F()), c = core.detail(r.caso).customer; await r.aviso;
  assert.notEqual(c.id, a.id); assert.equal(c.cuit, null); assert.equal(c.hits[0].other_id, a.id); assert.equal(core.customerDetail(a.id).email, null);
});
test('formulario: se responde por mail y la contestación vuelve al mismo caso', async () => {
  const { core, msg, sent, u } = setup(), r = core.form(F()); await r.aviso;
  await core.reply(r.caso, u, { body: 'Ya lo vemos' }); assert.equal(sent.at(-1).to, 'ana@sur.example');
  const m = msg('mail', 'ana@sur.example', 'gracias', { refs: ['out' + sent.length] });
  assert.equal(m.ticketId, r.caso); assert.equal(core.detail(r.caso).customer.identities.length, 2); assert.equal(core.customers('').length, 1);
  const s = core.form(F({ mail: '', documento: '30111222' })); await s.aviso; assert.equal(core.detail(s.caso).ticket.connected, false);
});
test('mail: de la casilla solo entra lo que sigue un caso', async () => {
  const { core, msg, sent, u } = setup(), r = core.form(F()), f = 'ana@sur.example'; await r.aviso;
  const es = (subject, from, refs = []) => core.esDeUnCaso({ subject, from, refs });
  assert.equal(es('Resumen del banco', 'banco@x.example'), false); assert.equal(es('Hola', f), false);
  assert.equal(es(`Re: aviso [#${r.caso}]`, 'otro@x.example'), false); assert.equal(es(`Re: aviso [#${r.caso}]`, f), true);
  await core.reply(r.caso, u, { body: 'Ya lo vemos' }); assert.equal(es('Re: x', f, ['out' + sent.length]), true);
  assert.equal(msg('mail', f, 'gracias', { subject: `Re: aviso [#${r.caso}]` }).ticketId, r.caso); assert.equal(core.list({}).length, 1);
  core.update(r.caso, u, { deleted: true }); assert.equal(es(`Re: aviso [#${r.caso}]`, f), false);
});
test('mail: un contacto registrado escribe de cero y abre otro caso en su ficha', async () => {
  const { core, msg } = setup(), f = 'ana@sur.example', antes = core.esDeUnCaso({ from: f, at: 9e15 });
  const r = core.form(F()); await r.aviso;
  const c = core.detail(r.caso).ticket.created, es = (from, at) => core.esDeUnCaso({ refs: [], subject: 'Otra consulta', from, at });
  assert.equal(antes, false); assert.equal(es(f, c + 1), true); assert.equal(es('banco@x.example', c + 1), false);
  assert.equal(es(f, c - 1), false); assert.equal(es(f, 0), false);
  const m = msg('mail', f, 'Necesito otra cosa', { subject: 'Otra consulta' }), m2 = msg('mail', f, 'Y una más', { subject: 'Tercera' });
  assert.equal(new Set([r.caso, m.ticketId, m2.ticketId]).size, 3); assert.equal(core.customers('').length, 1);
  assert.equal(core.detail(m.ticketId).customer.id, core.detail(r.caso).customer.id); assert.equal(core.detail(m.ticketId).ticket.subject, 'Otra consulta');
});
test('adjuntos: solo imágenes y PDF, salen con el mail y quedan en el caso', async () => {
  const db = openDb(':memory:'), sent = [], disco = new Map(); db.run("INSERT INTO users(name,email,pass) VALUES('Ana','a@a.a','x')");
  const con = { ready: () => true, send: async m => { sent.push(m); return 'o' + sent.length; } }, u = db.get('SELECT * FROM users');
  const core = createCore(db, { connectors: { mail: con, instagram: con }, guardar: (id, f) => disco.set(id, f) }), b = s => Buffer.from(s, 'latin1').toString('base64');
  const t = core.inbound({ channel: 'mail', externalId: 'a@x.example', handle: 'a@x.example', body: 'hola', extId: 'z1' }).ticketId, ig = core.inbound({ channel: 'instagram', externalId: 'g', handle: 'g', body: 'hola', extId: 'z2' }).ticketId;
  const pdf = { name: 'presu', data: b('%PDF-1.7 x') }, png = { name: '../a.png', data: b('\x89PNG\r\n..') };
  await core.reply(t, u, { body: '', files: [pdf, png] });
  assert.deepEqual(sent.at(-1).files.map(f => [f.name, f.mime]), [['presu.pdf', 'application/pdf'], ['..a.png', 'image/png']]);
  assert.deepEqual(core.detail(t).messages.at(-1).files.map(f => f.name), ['presu.pdf', '..a.png']); assert.equal(disco.size, 2);
  const n = sent.length;
  await assert.rejects(core.reply(t, u, { body: 'x', files: [{ name: 'foto.png', data: b('MZ<script>') }] }), /no es una imagen/);
  await assert.rejects(core.reply(t, u, { body: 'x', files: [{ name: 'g.pdf', data: b('%PDF-' + 'x'.repeat(15 * 1048576)) }] }), /15 MB/);
  await assert.rejects(core.reply(ig, u, { body: 'x', files: [pdf] }), /solo por mail/); assert.equal(sent.length, n);
  await core.reply(ig, u, { body: '', note: true, files: [pdf] }); assert.equal(core.detail(ig).messages.at(-1).files.length, 1);
});
test('etiquetas y tablero por estado', async () => {
  const { core, msg, u, clock } = setup(), r = core.form(F({ de: 'web', consulta: 'Sitio web: quiero uno' })); await r.aviso;
  assert.deepEqual(core.detail(r.caso).ticket.tags, ['Sitio web']);
  core.update(r.caso, u, { tags: ['sitio WEB', ' Urgente  ya ', 'urgente ya', ''] }); assert.deepEqual(core.detail(r.caso).ticket.tags, ['Sitio web', 'Urgente ya']);
  assert.ok(core.tags().includes('Urgente ya')); assert.throws(() => core.update(r.caso, u, { tags: 'x' })); assert.throws(() => core.update(r.caso, u, { tags: [...'123456789'] }));
  const m = msg('mail', 'otra@x.example', 'hola').ticketId, ver = () => core.list({ view: 'tablero' }).map(t => t.id).sort();
  core.update(m, u, { status: 'cerrado' }); assert.deepEqual(ver(), [r.caso, m].sort());
  clock.t += 31 * 864e5; assert.deepEqual(ver(), [r.caso]);
  assert.equal(core.rows().find(x => x.id === r.caso).tags, 'Sitio web, Urgente ya');
});
test('aviso: si falló no cuenta como enviado; si salió, no se repite en el día', async () => {
  let falla = true; const avisos = [], mail = { ready: () => true, send: async () => 'x', notice: async m => { await new Promise(r => setTimeout(r, 5)); if (falla) throw new Error('sin conexión'); avisos.push(m.to); } };
  const { core } = setup({ mail }), evs = r => core.detail(r.caso).events.map(e => e.text).filter(x => /mail/.test(x)).join('|'), manda = async () => { const r = core.form(F({ telefono: '' })); await r.aviso; return r; };
  assert.match(evs(await manda()), /No salió el aviso por mail: sin conexión/); assert.equal(avisos.length, 0);
  falla = false;
  const [a, b] = await Promise.all([manda(), manda()]);
  assert.deepEqual(avisos, ['ana@sur.example']); assert.match(evs(a), /enviado por mail/); assert.match(evs(b), /ya se mandó uno hoy/);
  assert.match(evs(await manda()), /ya se mandó uno hoy/); assert.equal(avisos.length, 1);
});
test('número de caso al azar: no se repite y el hilo sigue en el caso más nuevo', () => {
  const db = openDb(':memory:'), c = { t: 1e12 }, ns = [90000, 90000, 30000, 30000, 50000], core = createCore(db, { now: () => c.t, azar: () => ns.shift() });
  const m = (body, extId) => { c.t += 1000; return core.inbound({ channel: 'instagram', externalId: 'x', body, extId }).ticketId; };
  assert.equal(m('hola', 'a'), 90000); db.run("UPDATE tickets SET status='cerrado'");
  assert.equal(m('otra vez', 'b'), 30000); assert.equal(m('sigo', 'c'), 30000);
  assert.deepEqual(core.rows().map(r => r.id), [30000, 90000]);
});
