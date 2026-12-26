import test from 'node:test';
import assert from 'node:assert/strict';
import { esDelCliente, ajenas, abreCaso } from '../lib/mail.js';
import { openDb } from '../lib/db.js';
import { createCore } from '../lib/core.js';

test('historial: solo mails con la dirección exacta del cliente', () => {
  const e = (from, to) => ({ from: [{ address: from }], to: [{ address: to }] });
  assert.ok(esDelCliente(e('Ana@x.com', 'k@klab.com'), ['ana@x.com']));
  assert.ok(esDelCliente(e('k@klab.com', 'ana@x.com'), ['ana@x.com']));
  assert.ok(!esDelCliente(e('mariana@x.com', 'k@klab.com'), ['ana@x.com']));
  assert.ok(!esDelCliente({}, ['ana@x.com']) && !esDelCliente(undefined, ['ana@x.com']));
});
test('historial: nunca busca direcciones del propio equipo', () => {
  assert.deepEqual(ajenas(['fede@klab.com', 'ana@x.com', 'comercial@klab.com'], 'comercial@klab.com'), ['ana@x.com']);
  assert.deepEqual(ajenas(['ana@gmail.com', 'yo@gmail.com'], 'yo@gmail.com'), ['ana@gmail.com']);
});
test('historial: usa el mail del caso, no uno cargado a mano en la ficha', () => {
  const db = openDb(':memory:'), con = { ready: () => true, notice: async () => {}, send: async () => 'x' };
  const core = createCore(db, { connectors: { mail: con }, now: () => 1e12 });
  core.form({ id: '12345678901234567890', area: 'ventas', nombre: 'Ana', documento: '30111222', mail: 'Ana@X.com', telefono: '1123456789', consulta: 'Quiero un sistema de turnos' });
  const t = db.get('SELECT * FROM tickets');
  assert.deepEqual(core.correos(t.customer_id), ['ana@x.com']);
  core.editCustomer(t.customer_id, { name: 'Ana', email: 'otra@y.com' });
  assert.deepEqual(core.correos(t.customer_id), ['ana@x.com']);
});
test('mail nuevo: abre caso la persona misma, no un aviso que la nombra ni el equipo', () => {
  const e = (from, reply) => ({ from: [{ address: from }], replyTo: reply ? [{ address: reply }] : undefined }), k = 'comercial@klab.com';
  assert.equal(abreCaso(e('Ana@x.com', 'ana@x.com'), k), true); assert.equal(abreCaso(e('ana@x.com'), k), true);
  assert.equal(abreCaso(e('avisos@formularios.example', 'ana@x.com'), k), false);
  assert.equal(abreCaso(e('fede@klab.com'), k), false); assert.equal(abreCaso({}, k), false); assert.equal(abreCaso(undefined, k), false);
});
