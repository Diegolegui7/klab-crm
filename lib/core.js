import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normCuit, fmtCuit, findCuits } from './cuit.js';

export const STATUS = ['nuevo', 'abierto', 'pendiente', 'resuelto', 'cerrado'];
export const PRIORITY = ['baja', 'normal', 'alta', 'urgente'];
const DAY = 864e5;
export class AppError extends Error { constructor(msg, code = 400, extra = {}) { super(msg); this.code = code; this.extra = extra; } }

export function createCore(db, { filesDir, ownCuit = null, connectors = {}, notify = () => {}, now = Date.now } = {}) {
  const own = normCuit(ownCuit);
  const event = (ticket, user, text, customer = null, at = now()) =>
    db.run('INSERT INTO events(ticket_id,customer_id,user_id,text,created) VALUES(?,?,?,?,?)', ticket, customer, user, text, at);
  const need = (row, what) => { if (!row) throw new AppError(`No existe ${what}`, 404); return row; };
  const ticket = id => need(db.get('SELECT * FROM tickets WHERE id=?', id), 'ese ticket');
  const customer = id => need(db.get('SELECT * FROM customers WHERE id=?', id), 'ese cliente');

  function identity(channel, externalId, handle, display) {
    let i = db.get('SELECT * FROM identities WHERE channel=? AND external_id=?', channel, externalId);
    if (i) {
      if ((handle && handle !== i.handle) || (display && display !== i.display))
        db.run('UPDATE identities SET handle=?, display=? WHERE id=?', handle || i.handle, display || i.display, i.id);
      return i;
    }
    const c = db.run('INSERT INTO customers(name,created) VALUES(?,?)', display || handle || externalId, now()).lastInsertRowid;
    const id = db.run('INSERT INTO identities(customer_id,channel,external_id,handle,display) VALUES(?,?,?,?,?)', c, channel, externalId, handle || externalId, display || '').lastInsertRowid;
    return db.get('SELECT * FROM identities WHERE id=?', id);
  }

  function saveFiles(messageId, files = []) {
    for (const f of files) {
      const file = crypto.randomUUID();
      fs.mkdirSync(filesDir, { recursive: true });
      fs.writeFileSync(path.join(filesDir, file), f.content);
      db.run('INSERT INTO attachments(message_id,name,mime,size,file) VALUES(?,?,?,?,?)', messageId, String(f.name || 'archivo').slice(0, 200), f.mime || 'application/octet-stream', f.content.length, file);
    }
  }

  function byRefs(refs) {
    for (const r of refs ?? []) {
      const m = db.get('SELECT ticket_id FROM messages WHERE ext_id=?', r);
      if (m) return ticket(m.ticket_id);
    }
  }

  // Punto único de entrada de todos los canales. Repetir el mismo ext_id no duplica nada.
  function inbound({ channel, externalId, handle, display, subject, body, extId, refs, at, bulk = false, files }) {
    if (extId && db.get('SELECT 1 FROM messages WHERE ext_id=?', extId)) return null;
    const res = db.tx(() => {
      const idt = identity(channel, externalId, handle, display);
      const when = at ?? now();
      let t;
      if (channel === 'mail') {
        t = byRefs(refs);
        const n = !t && /\[#(\d+)\]/.exec(subject ?? '')?.[1];
        if (n) t = db.get('SELECT * FROM tickets WHERE id=? AND identity_id=?', Number(n), idt.id);
      } else t = db.get('SELECT * FROM tickets WHERE identity_id=? ORDER BY id DESC LIMIT 1', idt.id);
      if (t && (t.status === 'cerrado' || (t.status === 'resuelto' && when - (t.solved_at ?? 0) > 7 * DAY))) t = undefined;
      if (!t) {
        const s = (subject || body || 'Sin asunto').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Sin asunto';
        const id = db.run('INSERT INTO tickets(customer_id,identity_id,channel,subject,bulk,created,updated,last_in) VALUES(?,?,?,?,?,?,?,?)', idt.customer_id, idt.id, channel, s, bulk ? 1 : 0, when, when, when).lastInsertRowid;
        t = ticket(id);
        event(id, null, 'Ticket creado', null, when);
      } else {
        const back = t.status === 'resuelto' || t.status === 'pendiente';
        db.run('UPDATE tickets SET unread=1, updated=MAX(updated,?), last_in=MAX(COALESCE(last_in,0),?), status=?, solved_at=CASE WHEN ? THEN NULL ELSE solved_at END WHERE id=?', when, when, back ? 'abierto' : t.status, back ? 1 : 0, t.id);
        if (back) event(t.id, null, `Volvió a Abierto porque el cliente respondió (estaba ${t.status})`, null, when);
      }
      const mid = db.run('INSERT INTO messages(ticket_id,kind,body,ext_id,created) VALUES(?,?,?,?,?)', t.id, 'in', body || '', extId ?? null, when).lastInsertRowid;
      saveFiles(mid, files);
      const cur = customer(idt.customer_id).cuit;
      for (const c of findCuits(body ?? '')) if (c !== own && c !== cur)
        db.run('INSERT OR IGNORE INTO cuit_hits(identity_id,cuit) VALUES(?,?)', idt.id, c);
      return { ticketId: Number(t.id), messageId: Number(mid) };
    });
    notify({ type: 'ticket', id: res.ticketId });
    return res;
  }

  // Respuesta hecha fuera del CRM (desde Gmail o la app de Instagram): se suma al historial.
  function outboundEcho({ channel, externalId, body, extId, refs, at, files }) {
    if (extId && db.get('SELECT 1 FROM messages WHERE ext_id=?', extId)) return null;
    const t = channel === 'mail' ? byRefs(refs)
      : db.get('SELECT t.* FROM tickets t JOIN identities i ON i.id=t.identity_id WHERE i.channel=? AND i.external_id=? ORDER BY t.id DESC LIMIT 1', channel, externalId);
    if (!t) return null;
    const mine = db.get("SELECT id FROM messages WHERE ticket_id=? AND kind='out' AND ext_id IS NULL AND status='enviando' AND body=?", t.id, body);
    if (mine) { db.run("UPDATE messages SET ext_id=?, status='ok' WHERE id=?", extId, mine.id); return null; }
    db.tx(() => {
      const when = at ?? now();
      const mid = db.run("INSERT INTO messages(ticket_id,kind,body,ext_id,status,created) VALUES(?,'out',?,?,'externo',?)", t.id, body || '', extId ?? null, when).lastInsertRowid;
      saveFiles(mid, files);
      db.run("UPDATE tickets SET updated=MAX(updated,?), status=CASE WHEN status='nuevo' THEN 'abierto' ELSE status END WHERE id=?", when, t.id);
    });
    notify({ type: 'ticket', id: t.id });
    return t.id;
  }

  const windowOpen = t => t.channel === 'mail' || now() - (t.last_in ?? 0) < DAY;

  async function reply(ticketId, user, { body, note = false, status }) {
    body = String(body ?? '').trim();
    if (!body) throw new AppError('Escribí un mensaje');
    if (body.length > 20000) throw new AppError('El mensaje es demasiado largo');
    if (status && !STATUS.includes(status)) throw new AppError('Estado inválido');
    const t = ticket(ticketId);
    if (note) {
      db.run("INSERT INTO messages(ticket_id,kind,user_id,body,created) VALUES(?,'nota',?,?,?)", t.id, user.id, body, now());
      db.run('UPDATE tickets SET updated=? WHERE id=?', now(), t.id);
      notify({ type: 'ticket', id: t.id });
      return { ok: true };
    }
    if (t.status === 'cerrado') throw new AppError('El ticket está cerrado. Reabrilo para responder.');
    if (t.channel !== 'mail' && new TextEncoder().encode(body).length > 1000) throw new AppError('Es muy largo para Instagram o WhatsApp (máximo 1000 caracteres; los acentos y emojis cuentan más). Partilo en dos.');
    const con = connectors[t.channel];
    if (!con?.ready()) throw new AppError('Ese canal todavía no está conectado. Miralo en Canales.', 409);
    if (!windowOpen(t)) throw new AppError('Pasaron más de 24 h desde el último mensaje del cliente y Meta no deja responder por acá. Escribile por otro canal vinculado.', 409);
    const idt = db.get('SELECT * FROM identities WHERE id=?', t.identity_id);
    const mid = db.run("INSERT INTO messages(ticket_id,kind,user_id,body,status,created) VALUES(?,'out',?,?,'enviando',?)", t.id, user.id, body, now()).lastInsertRowid;
    try {
      const refs = db.all('SELECT ext_id FROM messages WHERE ticket_id=? AND ext_id IS NOT NULL ORDER BY created', t.id).map(r => r.ext_id);
      const ext = await con.send({ to: idt.external_id, body, ticket: t, refs });
      db.tx(() => {
        db.run("UPDATE messages SET status='ok', ext_id=COALESCE(ext_id,?) WHERE id=?", ext ?? null, mid);
        const next = status ?? (t.status === 'nuevo' ? 'abierto' : t.status);
        db.run('UPDATE tickets SET updated=?, unread=0, assignee_id=COALESCE(assignee_id,?) WHERE id=?', now(), user.id, t.id);
        if (!t.assignee_id) event(t.id, user.id, `Asignado a ${user.name}`);
        setStatus(ticket(t.id), user, next);
      });
      return { ok: true };
    } catch (e) {
      db.run("UPDATE messages SET status='error', error=? WHERE id=?", String(e.message).slice(0, 300), mid);
      throw new AppError(`No se pudo enviar: ${e.message}`, 502);
    } finally { notify({ type: 'ticket', id: t.id }); }
  }

  function setStatus(t, user, s) {
    if (t.status === s) return;
    db.run('UPDATE tickets SET status=?, solved_at=? WHERE id=?', s, s === 'resuelto' || s === 'cerrado' ? now() : null, t.id);
    event(t.id, user?.id ?? null, `Estado: ${t.status} → ${s}`);
  }

  function update(ticketId, user, p) {
    const t = ticket(ticketId);
    db.tx(() => {
      if (p.status !== undefined) { if (!STATUS.includes(p.status)) throw new AppError('Estado inválido'); setStatus(t, user, p.status); }
      if (p.priority !== undefined && p.priority !== t.priority) {
        if (!PRIORITY.includes(p.priority)) throw new AppError('Prioridad inválida');
        db.run('UPDATE tickets SET priority=? WHERE id=?', p.priority, t.id);
        event(t.id, user.id, `Prioridad: ${t.priority} → ${p.priority}`);
      }
      if (p.assignee_id !== undefined && p.assignee_id !== t.assignee_id) {
        const u = p.assignee_id === null ? null : need(db.get('SELECT * FROM users WHERE id=? AND active=1', Number(p.assignee_id)), 'esa persona');
        db.run('UPDATE tickets SET assignee_id=? WHERE id=?', u?.id ?? null, t.id);
        event(t.id, user.id, u ? `Asignado a ${u.name}` : 'Quedó sin asignar');
      }
      if (p.bulk !== undefined) db.run('UPDATE tickets SET bulk=? WHERE id=?', p.bulk ? 1 : 0, t.id);
      if (p.read) db.run('UPDATE tickets SET unread=0 WHERE id=?', t.id);
    });
    if (!(p.read && Object.keys(p).length === 1) || t.unread) notify({ type: 'ticket', id: t.id });
  }

  // Une dos fichas: canales, tickets e historial pasan a `into`.
  function merge(into, from, user) {
    if (into === from) return;
    db.tx(() => {
      const a = customer(into), b = customer(from);
      if (a.cuit && b.cuit && a.cuit !== b.cuit) throw new AppError('Tienen CUIT distintos: no se pueden unir');
      const ids = db.all('SELECT channel, handle FROM identities WHERE customer_id=?', b.id);
      db.run('UPDATE identities SET customer_id=? WHERE customer_id=?', a.id, b.id);
      db.run('UPDATE tickets SET customer_id=? WHERE customer_id=?', a.id, b.id);
      db.run('UPDATE events SET customer_id=? WHERE customer_id=?', a.id, b.id);
      db.run('DELETE FROM customers WHERE id=?', b.id);
      db.run('UPDATE customers SET cuit=COALESCE(cuit,?), company=CASE WHEN company=\'\' THEN ? ELSE company END, notes=TRIM(notes||char(10)||?, char(10)) WHERE id=?', b.cuit, b.company, b.notes, a.id);
      event(null, user.id, `Se vinculó ${ids.map(i => `${i.channel}: ${i.handle}`).join(', ')} (ficha “${b.name}”)`, a.id);
    });
  }

  function setCuit(customerId, value, user, confirm = false) {
    const c = customer(customerId), cuit = normCuit(value);
    if (!cuit) throw new AppError('Ese CUIT no es válido. Revisá los 11 números.');
    if (c.cuit === cuit) return { customerId: c.id };
    const other = db.get('SELECT * FROM customers WHERE cuit=?', cuit);
    if (other && c.cuit) throw new AppError(`Ese CUIT ya es de “${other.name}” y esta ficha tiene otro CUIT cargado`, 409);
    if (other && !confirm) throw new AppError(`El CUIT ${fmtCuit(cuit)} ya es de “${other.name}”`, 409, { conflict: { id: other.id, name: other.name, company: other.company, channels: db.all('SELECT channel, handle FROM identities WHERE customer_id=?', other.id) } });
    db.tx(() => {
      if (other) merge(other.id, c.id, user);
      else {
        db.run('UPDATE customers SET cuit=? WHERE id=?', cuit, c.id);
        event(null, user.id, `CUIT ${c.cuit ? `cambiado de ${fmtCuit(c.cuit)} a` : 'cargado:'} ${fmtCuit(cuit)}`, c.id);
      }
      db.run("UPDATE cuit_hits SET state='aceptado' WHERE cuit=? AND identity_id IN (SELECT id FROM identities WHERE customer_id=?)", cuit, other?.id ?? c.id);
    });
    notify({ type: 'customer', id: other?.id ?? c.id });
    return { customerId: other?.id ?? c.id };
  }

  // Deshace un vínculo: el canal se va a una ficha nueva con sus propios tickets.
  function unlink(identityId, user) {
    const i = need(db.get('SELECT * FROM identities WHERE id=?', identityId), 'ese canal');
    if (db.get('SELECT COUNT(*) n FROM identities WHERE customer_id=?', i.customer_id).n < 2) throw new AppError('Es el único canal de esta ficha');
    const id = db.tx(() => {
      const n = db.run('INSERT INTO customers(name,created) VALUES(?,?)', i.display || i.handle, now()).lastInsertRowid;
      db.run('UPDATE identities SET customer_id=? WHERE id=?', n, i.id);
      db.run('UPDATE tickets SET customer_id=? WHERE identity_id=?', n, i.id);
      event(null, user.id, `Se desvinculó ${i.channel}: ${i.handle}`, i.customer_id);
      event(null, user.id, `Ficha separada de “${customer(i.customer_id).name}”`, n);
      return Number(n);
    });
    notify({ type: 'customer', id });
    return { customerId: id };
  }

  function dismissHit(identityId, cuit) { db.run("UPDATE cuit_hits SET state='descartado' WHERE identity_id=? AND cuit=?", identityId, cuit); }

  function editCustomer(id, p) {
    const c = customer(id);
    const name = String(p.name ?? c.name).trim();
    if (!name) throw new AppError('Falta el nombre');
    db.run('UPDATE customers SET name=?, company=?, notes=? WHERE id=?', name.slice(0, 120), String(p.company ?? c.company).trim().slice(0, 120), String(p.notes ?? c.notes).slice(0, 5000), id);
    notify({ type: 'customer', id });
  }

  const like = q => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const VIEWS = {
    activos: "t.status IN ('nuevo','abierto','pendiente') AND t.bulk=0",
    mios: "t.status IN ('nuevo','abierto','pendiente') AND t.assignee_id=:me",
    sin: "t.status IN ('nuevo','abierto','pendiente') AND t.assignee_id IS NULL AND t.bulk=0",
    pendientes: "t.status='pendiente'",
    resueltos: "t.status IN ('resuelto','cerrado')",
    auto: "t.bulk=1 AND t.status IN ('nuevo','abierto','pendiente')",
    todos: '1=1',
  };
  function list({ view = 'activos', channel, q, me }) {
    const cond = [VIEWS[view] ?? VIEWS.activos], a = {};
    if (cond[0].includes(':me')) a.me = me;
    if (channel) { cond.push('t.channel=:ch'); a.ch = channel; }
    q = String(q ?? '').trim();
    if (q) {
      const d = q.replace(/[\s.\-]/g, '');
      a.q = like(q); a.id = Number(/^#?(\d{1,9})$/.exec(q)?.[1] ?? -1); a.d = /^\d{4,}$/.test(d) ? `%${d}%` : '-';
      cond.push("(t.id=:id OR t.subject LIKE :q ESCAPE '\\' OR c.name LIKE :q ESCAPE '\\' OR c.company LIKE :q ESCAPE '\\' OR i.handle LIKE :q ESCAPE '\\' OR c.cuit LIKE :d OR EXISTS(SELECT 1 FROM messages m WHERE m.ticket_id=t.id AND m.body LIKE :q ESCAPE '\\'))");
    }
    return db.all(`SELECT t.id,t.channel,t.subject,t.status,t.priority,t.unread,t.updated,t.created,t.assignee_id,u.name assignee,c.id customer_id,c.name customer,c.company,c.cuit,i.handle,
      (SELECT CASE kind WHEN 'out' THEN 'Vos: ' WHEN 'nota' THEN 'Nota: ' ELSE '' END||substr(body,1,140) FROM messages m WHERE m.ticket_id=t.id ORDER BY created DESC,id DESC LIMIT 1) preview
      FROM tickets t JOIN customers c ON c.id=t.customer_id JOIN identities i ON i.id=t.identity_id LEFT JOIN users u ON u.id=t.assignee_id
      WHERE ${cond.join(' AND ')} ORDER BY t.updated DESC LIMIT 200`, a);
  }
  function counts(me) {
    const o = {};
    for (const [k, w] of Object.entries(VIEWS)) o[k] = db.get(`SELECT COUNT(*) n FROM tickets t WHERE ${w}`, ...(w.includes(':me') ? [{ me }] : [])).n;
    return o;
  }
  function detail(id) {
    const t = ticket(id);
    const messages = db.all('SELECT m.*, u.name user FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE ticket_id=? ORDER BY created,m.id', id);
    for (const m of messages) m.files = db.all('SELECT id,name,mime,size FROM attachments WHERE message_id=?', m.id);
    return {
      ticket: { ...t, identity: db.get('SELECT * FROM identities WHERE id=?', t.identity_id), can_reply: windowOpen(t), connected: !!connectors[t.channel]?.ready() },
      messages, events: db.all('SELECT e.*, u.name user FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE ticket_id=? ORDER BY created,e.id', id),
      customer: customerDetail(t.customer_id),
    };
  }
  function customerDetail(id) {
    const c = customer(id);
    return {
      ...c, cuit_fmt: fmtCuit(c.cuit),
      identities: db.all('SELECT * FROM identities WHERE customer_id=? ORDER BY id', id),
      tickets: db.all('SELECT t.id,t.channel,t.subject,t.status,t.priority,t.created,t.updated,u.name assignee FROM tickets t LEFT JOIN users u ON u.id=t.assignee_id WHERE customer_id=? ORDER BY t.updated DESC', id),
      events: db.all('SELECT e.*, u.name user FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE customer_id=? ORDER BY created DESC', id),
      hits: db.all(`SELECT h.identity_id,h.cuit,i.channel,i.handle,o.id other_id,o.name other_name FROM cuit_hits h JOIN identities i ON i.id=h.identity_id LEFT JOIN customers o ON o.cuit=h.cuit
        WHERE i.customer_id=? AND h.state='pendiente' AND h.cuit IS NOT ?`, id, c.cuit).map(h => ({ ...h, cuit_fmt: fmtCuit(h.cuit) })),
    };
  }
  // Historial completo del cliente: todos los canales y tickets en un solo hilo.
  function timeline(id) {
    customer(id);
    const messages = db.all(`SELECT m.*, u.name user, t.channel, t.subject, i.handle FROM messages m JOIN tickets t ON t.id=m.ticket_id JOIN identities i ON i.id=t.identity_id LEFT JOIN users u ON u.id=m.user_id WHERE t.customer_id=? ORDER BY m.created,m.id`, id);
    for (const m of messages) m.files = db.all('SELECT id,name,mime,size FROM attachments WHERE message_id=?', m.id);
    return { messages, events: db.all('SELECT e.*, u.name user FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE e.customer_id=? OR e.ticket_id IN (SELECT id FROM tickets WHERE customer_id=?) ORDER BY created,e.id', id, id) };
  }
  function customers(q) {
    q = String(q ?? '').trim(); const d = q.replace(/[\s.\-]/g, '');
    return db.all(`SELECT c.*, (SELECT COUNT(*) FROM tickets t WHERE t.customer_id=c.id) tickets, (SELECT group_concat(DISTINCT channel) FROM identities i WHERE i.customer_id=c.id) channels,
      (SELECT MAX(updated) FROM tickets t WHERE t.customer_id=c.id) last FROM customers c
      WHERE c.name LIKE :q ESCAPE '\\' OR c.company LIKE :q ESCAPE '\\' OR c.cuit LIKE :d OR EXISTS(SELECT 1 FROM identities i WHERE i.customer_id=c.id AND i.handle LIKE :q ESCAPE '\\')
      ORDER BY last DESC LIMIT 300`, { q: like(q), d: /^\d{4,}$/.test(d) ? `%${d}%` : '-' }).map(c => ({ ...c, cuit_fmt: fmtCuit(c.cuit) }));
  }
  const msgStatus = (extId, status, error) => {
    const m = db.get('SELECT * FROM messages WHERE ext_id=?', extId);
    if (m) { db.run('UPDATE messages SET status=?, error=? WHERE id=?', status, error ?? null, m.id); notify({ type: 'ticket', id: m.ticket_id }); }
  };
  return { db, inbound, outboundEcho, reply, update, merge, setCuit, unlink, dismissHit, editCustomer, list, counts, detail, customerDetail, timeline, customers, msgStatus };
}
