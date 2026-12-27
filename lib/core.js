import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { normCuit, fmtCuit, fmtDni, fmtDoc, dniOf, parseDoc, findDocs, fresh } from './cuit.js';

export const STATUS = ['nuevo', 'abierto', 'pendiente', 'resuelto', 'cerrado'];
// Etiquetas que siempre se ofrecen: los servicios del formulario de la web. El equipo puede crear otras.
export const TAGS = ['Sitio web', 'Tienda online', 'App móvil', 'Software a medida', 'Automatización e IA', 'Testing y QA', 'Sitio web con video de drone'];
export const PRIORITY = ['baja', 'normal', 'alta', 'urgente'];
export const AREA = ['sin', 'ventas', 'soporte'];
const AREAS = { sin: 'Sin clasificar', ventas: 'Ventas', soporte: 'Soporte' };
const PLANTILLA = 'completá estos datos:\n\nNombre:\nEmpresa:\nCUIT/CUIL:\nDNI:\nMail:\nTeléfono:\nProblema o consulta:\n\nCon el CUIT/CUIL o el DNI alcanza.';
export const AUTO = {
  on: true, channels: ['instagram'],
  menu: '¡Hola! Gracias por escribir a Klab Soft 👋 ¿En qué te ayudamos?\n\n1. Quiero conocer los servicios\n2. Ya soy cliente y tengo un problema\n\nRespondé 1 o 2.',
  ventas: '¡Genial! Para asesorarte, ' + PLANTILLA,
  soporte: 'Lamentamos el inconveniente. Para ayudarte, ' + PLANTILLA,
  falta_doc: '¡Gracias! Ya anotamos tu consulta. Nos falta tu CUIT/CUIL o tu DNI para registrarla a tu nombre, y un mail o teléfono para avisarte.',
  falta_contacto: '¡Gracias! Ya anotamos tu consulta. ¿Nos pasás un mail o un teléfono para avisarte cómo sigue?',
  falta_consulta: '¡Gracias! Ya tenemos tus datos. Ahora contanos en qué te ayudamos.',
  gracias: '¡Listo! Ya registramos tu consulta. Alguien del equipo te responde por acá.',
  aviso: 'Hola, recibimos tu consulta en Klab Soft y ya estamos haciendo el seguimiento. Tu número de caso es {caso}. Pronto vas a recibir una respuesta.\n\nSi no nos escribiste vos, ignorá este mensaje.',
};
const choice = b => { const t = b.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /^(opcion\s*)?(2|dos)(\D|$)/.test(t) || /ya soy cliente/.test(t) ? 'soporte' : /^(opcion\s*)?(1|uno)(\D|$)/.test(t) || /(conocer|informacion|info|interesad\w*).{0,25}servicio/.test(t) ? 'ventas' : null; };
// Lo que la persona cuenta, sin la opción elegida, sus datos ni los saludos.
const DATO = /^[\s•*-]*(nombre( y apellido)?|empresa|(cuit|cuil|dni)([\s/]+(o\s+)?(cuit|cuil|dni))*|(e-?)?mail|correo|tel[eé]fono|tel|celular|whatsapp)\s*:.*$|^\s*con el cuit\/cuil o el dni alcanza\.?\s*$/gim;
const MAIL = /[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}/i;
const TEL = /\b(tel[eé]fono|tel|celular|cel|whatsapp|n[uú]mero)\b[^\d+\n]{0,15}(\+?\d[\d\s().-]{6,20}\d)/i;
export const normMail = v => { const m = MAIL.exec(String(v ?? '')); return m && m[0].length <= 120 ? m[0].toLowerCase() : null; };
// Deja el número como lo pide WhatsApp. Sin código de país, se toma como argentino.
export function normTel(v) {
  const raw = String(v ?? '').trim(); let d = raw.replace(/\D/g, '').replace(/^00/, '');
  if (raw.startsWith('+') && !d.startsWith('54')) return /^\d{8,15}$/.test(d) ? d : null;
  d = d.replace(/^54(?=\d{10,})/, '').replace(/^9(?=\d{10}$)/, '').replace(/^0/, '');
  return /^\d{10}$/.test(d) ? '549' + d : null;
}
const contacto = (body, asked) => { const t = fresh(body); return { email: normMail(t), phone: normTel(TEL.exec(t)?.[2] ?? (asked && /^\s*\+?[\d\s().-]{10,20}\s*$/.test(t) && !findDocs(t).length ? t : '')) }; };
function consultaDe(body) {
  const t = fresh(body).replace(/^\s*(opci[oó]n\s*)?[12](?=\D|$)[\s.):,-]*/i, '').replace(DATO, '').replace(new RegExp(MAIL, 'gi'), '').replace(TEL, '').replace(/^[\s•*-]*(problema o consulta|problema|consulta)\s*:/gim, '').replace(/^[\s•*-]*qu[eé] (necesit[aá]s|est[aá] fallando)[^:\n]*:/gim, '')
    .replace(/((mi|el|nuestro)\s+)?\b(mail|correo) (es|:)/gi, '').replace(/((mi|el|nuestro)\s+)?\b(cuit|cuil|dni|documento)\b(\s+(es|de la empresa))*/gi, '').replace(/(?<!\d)(\d{2}[-.\s]?\d{8}[-.\s]?\d|\d{1,2}\.?\d{3}\.?\d{3})(?!\d)/g, '').replace(/^[\s.,;:-]+/, '').trim();
  return t.replace(/\b(hola|buen(as|os)?|d[ií]as?|tardes|noches|gracias|muchas|ok|dale|s[ií]|listo|perfecto)\b/gi, '').replace(/[^\p{L}]/gu, '').length > 4 ? t : '';
}
const dato = (body, k) => new RegExp(`^[\\s•*-]*${k}\\s*:[ \\t]*(\\S.{0,79})$`, 'im').exec(body)?.[1].trim();
const DAY = 864e5;
export class AppError extends Error { constructor(msg, code = 400, extra = {}) { super(msg); this.code = code; this.extra = extra; } }

export function createCore(db, { filesDir, ownCuit = null, connectors = {}, notify = () => {}, now = Date.now, azar = null, guardar = null } = {}) {
  const own = normCuit(ownCuit);
  const event = (ticket, user, text, customer = null, at = now()) =>
    db.run('INSERT INTO events(ticket_id,customer_id,user_id,text,created) VALUES(?,?,?,?,?)', ticket, customer, user, text, at);
  const need = (row, what) => { if (!row) throw new AppError(`No existe ${what}`, 404); return row; };
  const ticket = id => need(db.get('SELECT * FROM tickets WHERE id=?', id), 'ese ticket');
  const customer = id => need(db.get('SELECT * FROM customers WHERE id=?', id), 'ese cliente');

  // Número de caso al azar entre 20000 y 99999: no muestra cuántas consultas hay. Sin `azar` (demo y pruebas) son correlativos.
  function numero() {
    for (let i = 0; azar && i < 200; i++) { const n = azar(); if (!db.get('SELECT 1 FROM tickets WHERE id=?', n)) return n; }
    return null;
  }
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
      if (guardar) guardar(file, f);
      else { fs.mkdirSync(filesDir, { recursive: true }); fs.writeFileSync(path.join(filesDir, file), f.content); }
      db.run('INSERT INTO attachments(message_id,name,mime,size,file) VALUES(?,?,?,?,?)', messageId, String(f.name || 'archivo').slice(0, 200), f.mime || 'application/octet-stream', f.content.length, file);
    }
  }

  // Adjuntos que manda el equipo: imágenes y PDF. El tipo sale del contenido, no del nombre.
  const FIRMAS = [['image/png', '89504e47'], ['image/jpeg', 'ffd8ff'], ['image/gif', '47494638'], ['application/pdf', '255044462d']], EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf' };
  function adjuntos(lista) {
    if (lista === undefined) return [];
    if (!Array.isArray(lista) || lista.length > 10) throw new AppError('Se pueden adjuntar hasta 10 archivos por mensaje');
    let total = 0;
    return lista.map(f => {
      let content; try { content = Uint8Array.from(atob(String(f?.data ?? '')), x => x.charCodeAt(0)); } catch { throw new AppError('No se pudo leer un adjunto. Volvé a elegirlo.'); }
      const hex = [...content.subarray(0, 12)].map(b => b.toString(16).padStart(2, '0')).join('');
      const mime = FIRMAS.find(([, h]) => hex.startsWith(h))?.[0] ?? (hex.startsWith('52494646') && hex.endsWith('57454250') ? 'image/webp' : null);
      let name = String(f.name ?? '').replace(/[\p{Cc}\\/]/gu, '').trim().slice(-120) || 'archivo';
      if (!mime) throw new AppError(`“${name}” no es una imagen ni un PDF`);
      if (!(mime === 'image/jpeg' ? /\.jpe?g$/i : new RegExp(`\\.${EXT[mime]}$`, 'i')).test(name)) name += '.' + EXT[mime];
      if ((total += content.length) > 15 * 1024 * 1024) throw new AppError('Los adjuntos pasan los 15 MB en total. Mandalos en dos mensajes.');
      return { name, mime, content };
    });
  }
  // Etiquetas de un caso: sin repetidas, y con la misma escritura que ya se usa en otros.
  const tagsDe = t => { try { return JSON.parse(t.tags); } catch { return []; } };
  function tags() {
    const m = new Map(TAGS.map(x => [x.toLowerCase(), x]));
    for (const r of db.all("SELECT DISTINCT tags FROM tickets WHERE tags<>'[]' AND deleted IS NULL")) for (const x of tagsDe(r)) if (!m.has(x.toLowerCase())) m.set(x.toLowerCase(), x);
    return [...m.values()];
  }
  function setTags(t, user, lista) {
    if (!Array.isArray(lista)) throw new AppError('Etiquetas inválidas');
    const usadas = new Map(tags().map(x => [x.toLowerCase(), x])), m = new Map();
    for (const v of lista) { const x = String(v ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim(), k = x.toLowerCase(); if (x && !m.has(k)) m.set(k, usadas.get(k) ?? x); }
    if (m.size > 8) throw new AppError('Un caso puede tener hasta 8 etiquetas');
    const antes = tagsDe(t), ahora = [...m.values()], mas = ahora.filter(x => !antes.includes(x)), menos = antes.filter(x => !ahora.includes(x));
    if (!mas.length && !menos.length) return;
    db.run('UPDATE tickets SET tags=? WHERE id=?', JSON.stringify(ahora), t.id);
    event(t.id, user?.id ?? null, [mas.length && `Etiqueta agregada: ${mas.join(', ')}`, menos.length && `Etiqueta quitada: ${menos.join(', ')}`].filter(Boolean).join('. '));
  }

  function byRefs(refs) {
    for (const r of refs ?? []) {
      const m = db.get('SELECT ticket_id FROM messages WHERE ext_id=?', r);
      if (m) return ticket(m.ticket_id);
    }
  }

  // "[#12]" en el asunto vale solo si escribe la persona de ese caso.
  function byNumber(subject, from) {
    const n = /\[#(\d+)\]/.exec(subject ?? '')?.[1];
    return n ? db.get("SELECT t.* FROM tickets t JOIN identities i ON i.id=t.identity_id WHERE t.id=? AND ((i.channel='mail' AND i.external_id=?) OR (t.channel='web' AND t.email=?))", Number(n), from, from) : undefined;
  }
  // Último caso vivo de quien ya dejó ese mail (en el formulario o escribiendo por mail), anterior a `at`.
  const casoDe = (mail, at) => db.get("SELECT t.* FROM tickets t JOIN identities i ON i.id=t.identity_id WHERE t.deleted IS NULL AND t.created<=? AND (lower(t.email)=? OR (i.channel='mail' AND i.external_id=?)) ORDER BY t.created DESC, t.id DESC LIMIT 1", at, mail, mail);
  // De la casilla solo entra lo que sigue un caso y, si se pasa la fecha, los mails nuevos de un contacto ya registrado. El resto no se baja ni se guarda.
  const esDeUnCaso = ({ refs, subject, from, at }) => { const t = byRefs(refs) ?? byNumber(subject, from); return t ? !t.deleted : !!(at && from && casoDe(from, at)); };

  // Punto único de entrada de todos los canales. Repetir el mismo ext_id no duplica nada.
  const auto = () => ({ ...AUTO, ...JSON.parse(db.get("SELECT v FROM kv WHERE k='auto'")?.v ?? '{}') });
  function setAuto(p) {
    const a = auto(), n = { ...a };
    if (p.on !== undefined) n.on = !!p.on;
    for (const k of ['menu', 'ventas', 'soporte', 'falta_doc', 'falta_contacto', 'falta_consulta', 'gracias', 'aviso']) if (p[k] !== undefined) {
      n[k] = String(p[k]).trim();
      if (!n[k] || new TextEncoder().encode(n[k]).length > 1000) throw new AppError('Cada texto tiene que tener entre 1 y 1000 caracteres');
    }
    db.run("INSERT INTO kv(k,v) VALUES('auto',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", JSON.stringify(n));
    return n;
  }
  function setArea(t, user, area) {
    if (t.area === area) return;
    db.run('UPDATE tickets SET area=? WHERE id=?', area, t.id);
    event(t.id, user?.id ?? null, `Tipo de consulta: ${AREAS[area]}`);
  }
  async function autoSend(id, body) {
    const t = ticket(id), con = connectors[t.channel];
    if (!con?.ready()) return;
    const mid = db.run("INSERT INTO messages(ticket_id,kind,body,status,auto,created) VALUES(?,'out',?,'enviando',1,?)", id, body, now()).lastInsertRowid;
    try {
      const ext = await con.send({ to: db.get('SELECT external_id e FROM identities WHERE id=?', t.identity_id).e, body, ticket: t, refs: [] });
      db.run("UPDATE messages SET status='ok', ext_id=COALESCE(ext_id,?) WHERE id=?", ext ?? null, mid);
    } catch (e) { db.run("UPDATE messages SET status='error', error=? WHERE id=?", String(e.message).slice(0, 300), mid); }
    notify({ type: 'ticket', id });
  }
  // Aviso de seguimiento a los datos que dejó en este caso. Uno por caso, y uno por día a cada dirección. Solo cuentan los que salieron: si falló, el próximo caso avisa.
  const avisando = new Map();
  async function avisar(id) {
    const t = ticket(id), body = auto().aviso.replaceAll('{caso}', id);
    if (t.avisado) return;
    db.run('UPDATE tickets SET avisado=? WHERE id=?', now(), id);
    await Promise.all([['mail', 'email', 'mail'], ['whatsapp', 'phone', 'WhatsApp']].map(async ([ch, k, label]) => {
      if (!t[k]) return;
      const salio = `Aviso de seguimiento enviado por ${label} a ${t[k]}`, clave = ch + t[k];
      while (avisando.has(clave)) await avisando.get(clave); // si hay otro en camino a la misma dirección, espera a ver si sale
      if (db.get('SELECT 1 FROM events WHERE text=? AND created>?', salio, now() - DAY)) return event(id, null, `No se repitió el aviso por ${label}: ya se mandó uno hoy a ${t[k]}`);
      let fin; avisando.set(clave, new Promise(ok => { fin = ok; }));
      try {
        const con = connectors[ch];
        if (!con?.ready() || !con.notice) throw new Error('el canal todavía no está conectado');
        await con.notice({ to: t[k], subject: `Recibimos tu consulta, caso ${id} [#${id}]`, body, ticket: t });
        event(id, null, salio);
      } catch (e) { event(id, null, `No salió el aviso por ${label}: ${String(e.message).slice(0, 200)}`); }
      finally { avisando.delete(clave); fin(); }
    }));
    notify({ type: 'ticket', id });
  }
  // Menú de entrada: se manda una sola vez por caso y nunca a quien ya identificamos.
  function menuStep(id, body, isNew, when, gaveDoc) {
    const a = auto(), t = ticket(id), c = customer(t.customer_id);
    if (!a.on || !a.channels.includes(t.channel) || t.bulk || now() - when > 6e5) return null;
    const menu = m => db.run('UPDATE tickets SET menu=? WHERE id=?', m, id);
    if (isNew) {
      if (c.cuit || c.dni) { menu('listo'); if (t.area === 'sin') setArea(t, null, 'soporte'); return null; }
      menu('enviado'); return a.menu;
    }
    let k = null;
    if (t.menu === 'enviado') {
      k = t.area === 'sin' ? choice(body) : null;
      if (!k) return null;
      setArea(t, null, k); menu('pide');
    } else if (!/^pide/.test(t.menu)) return null;
    const txt = consultaDe(body), company = dato(body, 'empresa'), name = dato(body, 'nombre(?: y apellido)?');
    if (company && !c.company) db.run('UPDATE customers SET company=? WHERE id=?', company, c.id);
    if (name && db.get('SELECT COUNT(*) n FROM identities WHERE customer_id=?', c.id).n === 1) db.run('UPDATE customers SET name=? WHERE id=?', name, c.id);
    if (txt) {
      if (!t.consulta) { db.run('UPDATE tickets SET subject=? WHERE id=?', txt.split('\n')[0].slice(0, 90), id); event(id, null, 'Consulta registrada'); }
      db.run('UPDATE tickets SET consulta=? WHERE id=?', [t.consulta, txt].filter(Boolean).join('\n').slice(0, 2000), id);
    }
    const got = contacto(body, t.menu !== 'enviado'), solo = db.get('SELECT COUNT(*) n FROM identities WHERE customer_id=?', c.id).n === 1;
    for (const f of ['email', 'phone']) if (got[f]) {
      db.run(`UPDATE tickets SET ${f}=? WHERE id=?`, got[f], id);
      if (solo) db.run(`UPDATE customers SET ${f}=COALESCE(${f},?) WHERE id=?`, got[f], c.id); // nunca toca los datos de una ficha ya compartida
    }
    const hasTo = !!(got.email || got.phone || t.email || t.phone), hasTxt = !!(txt || t.consulta), hasDoc = !!(c.cuit || c.dni || gaveDoc);
    if (hasTxt && hasDoc && (hasTo || t.menu === 'pide2')) { menu('listo'); return a.gracias; }
    if (k && !hasTxt && !hasDoc && !hasTo) return a[k];
    if (t.menu !== 'pide2' && (hasTxt || hasDoc || hasTo)) { menu('pide2'); return !hasTxt ? a.falta_consulta : !hasDoc ? a.falta_doc : a.falta_contacto; }
    return null;
  }

  // Une la ficha por documento cuando el cliente lo manda. Devuelve la ficha final o null si hay que decidirlo a mano.
  function linkDoc(customerId, value, user, viaAuto) {
    const c = customer(customerId), isCuit = value.length === 11, dni = isCuit ? dniOf(value) : value;
    if (isCuit ? c.cuit === value : c.dni === value) return c.id;
    if (isCuit ? c.cuit : c.dni) return null;
    const other = (isCuit && db.get('SELECT * FROM customers WHERE cuit=?', value)) || (dni && db.get('SELECT * FROM customers WHERE dni=?', dni)) || null;
    let id = c.id;
    // Saber un CUIT no prueba ser de esa empresa: si ya es de otra ficha, une una persona del equipo.
    if (viaAuto && other && other.id !== c.id) return null;
    if (other && other.id !== c.id) {
      if ((other.cuit && c.cuit && other.cuit !== c.cuit) || (other.dni && c.dni && other.dni !== c.dni) || (isCuit && other.cuit && other.cuit !== value)) return null;
      merge(other.id, c.id, user, viaAuto ? `, solo, por ${fmtDoc(value)}` : ''); id = other.id;
    }
    const x = customer(id);
    if (isCuit && !x.cuit) { db.run('UPDATE customers SET cuit=? WHERE id=?', value, id); event(null, user?.id ?? null, `${fmtDoc(value)} cargado${viaAuto ? ' del mensaje del cliente' : ''}`, id); }
    if (dni && !customer(id).dni && !db.get('SELECT 1 FROM customers WHERE dni=?', dni)) { db.run('UPDATE customers SET dni=? WHERE id=?', dni, id); if (!isCuit) event(null, user?.id ?? null, `${fmtDoc(dni)} cargado${viaAuto ? ' del mensaje del cliente' : ''}`, id); }
    return id;
  }

  function inbound({ channel, externalId, handle, display, subject, body, extId, refs, at, bulk = false, files, docs: given }) {
    if (extId && db.get('SELECT 1 FROM messages WHERE ext_id=?', extId)) return null;
    const res = db.tx(() => {
      const idt = identity(channel, externalId, handle, display);
      const when = at ?? now();
      let t;
      if (channel === 'mail') {
        t = byRefs(refs);
        t ??= byNumber(subject, externalId);
      } else t = db.get('SELECT * FROM tickets WHERE identity_id=? ORDER BY created DESC, id DESC LIMIT 1', idt.id);
      // Contesta por mail un caso que entró por el formulario: es la misma persona, va a la misma ficha.
      if (t?.channel === 'web' && t.email === externalId && idt.customer_id !== t.customer_id && !db.get('SELECT 1 FROM tickets WHERE customer_id=?', idt.customer_id)) merge(t.customer_id, idt.customer_id, null, ', solo, porque respondió este caso');
      if (t && (t.deleted || t.status === 'cerrado' || (t.status === 'resuelto' && when - (t.solved_at ?? 0) > 7 * DAY))) t = undefined;
      const isNew = !t;
      if (!t && channel === 'mail') {
        // Mail nuevo de alguien que ya completó el formulario: caso nuevo, en su misma ficha.
        const antes = casoDe(externalId, when);
        if (antes && antes.customer_id !== idt.customer_id && !db.get('SELECT 1 FROM tickets WHERE customer_id=?', idt.customer_id)) merge(antes.customer_id, idt.customer_id, null, ', solo, porque es el mail que dejó en un caso');
        idt.customer_id = db.get('SELECT customer_id c FROM identities WHERE id=?', idt.id).c;
      }
      if (!t) {
        const s = (subject || body || 'Sin asunto').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Sin asunto';
        const id = db.run('INSERT INTO tickets(id,customer_id,identity_id,channel,subject,bulk,created,updated,last_in) VALUES(?,?,?,?,?,?,?,?,?)', numero(), idt.customer_id, idt.id, channel, s, bulk ? 1 : 0, when, when, when).lastInsertRowid;
        t = ticket(id);
        event(id, null, 'Ticket creado', null, when);
      } else {
        const back = t.status === 'resuelto' || t.status === 'pendiente';
        db.run('UPDATE tickets SET unread=1, updated=MAX(updated,?), last_in=MAX(COALESCE(last_in,0),?), status=?, solved_at=CASE WHEN ? THEN NULL ELSE solved_at END WHERE id=?', when, when, back ? 'abierto' : t.status, back ? 1 : 0, t.id);
        if (back) event(t.id, null, `Volvió a Abierto porque el cliente respondió (estaba ${t.status})`, null, when);
      }
      const mid = db.run('INSERT INTO messages(ticket_id,kind,body,ext_id,created) VALUES(?,?,?,?,?)', t.id, 'in', body || '', extId ?? null, when).lastInsertRowid;
      saveFiles(mid, files);
      const docs = (given ?? findDocs(body ?? '', /^pide/.test(t.menu))).filter(d => d !== own);
      const ownerId = () => db.get('SELECT customer_id c FROM identities WHERE id=?', idt.id).c;
      // La plantilla pide CUIT y DNI: si vienen uno de cada uno, vincula el CUIT y el DNI solo completa la ficha.
      const par = docs.length === 2 && docs.filter(d => d.length === 11).length === 1;
      for (const d of docs.sort((x, y) => y.length - x.length)) {
        let done = false;
        if (docs.length === 1 || (par && d.length === 11)) done = linkDoc(ownerId(), d, null, true);
        else if (par && !customer(ownerId()).dni && !db.get('SELECT 1 FROM customers WHERE dni=?', d)) done = db.run('UPDATE customers SET dni=? WHERE id=?', d, ownerId());
        const cid = ownerId();
        if (!done && ![customer(cid).cuit, customer(cid).dni].includes(d)) db.run('INSERT OR IGNORE INTO cuit_hits(identity_id,cuit) VALUES(?,?)', idt.id, d);
      }
      const say = menuStep(t.id, body ?? '', isNew, when, docs.length > 0);
      const x = ticket(t.id), avisa = x.menu === 'listo' && !x.avisado && !!(x.email || x.phone);
      return { ticketId: Number(t.id), messageId: Number(mid), say, avisa };
    });
    res.auto = Promise.all([res.say && autoSend(res.ticketId, res.say), res.avisa && avisar(res.ticketId)]);
    notify({ type: 'ticket', id: res.ticketId });
    return res;
  }

  // Formulario público. Cada envío entra como contacto nuevo: nunca se suma solo a la ficha de otro ni avisa si el documento ya existe.
  function form(p) {
    const s = (k, n) => String(p?.[k] ?? '').replace(/[^\P{Cc}\n]/gu, '').trim().slice(0, n), fail = (campo, m) => { throw new AppError(m, 400, { campo }); };
    const area = s('area', 10), name = s('nombre', 80).replace(/\n/g, ' '), company = s('empresa', 80).replace(/\n/g, ' '), consulta = s('consulta', 3000), mail = s('mail', 120), tel = s('telefono', 30), key = s('id', 40);
    if (area !== 'ventas' && area !== 'soporte') fail('area', 'Elegí en qué te ayudamos');
    if (name.length < 2) fail('nombre', 'Escribí tu nombre');
    const doc = parseDoc(s('documento', 20)), email = normMail(mail), phone = normTel(tel);
    // En la web de Klab el documento es opcional: ahí escribe gente que todavía no es cliente.
    if (!doc && (s('documento', 20) || s('de', 12) !== 'web')) fail('documento', 'Revisá el CUIT, CUIL o DNI: hay algún número de más o de menos');
    if (!mail && !tel) fail('mail', 'Dejanos un mail o un teléfono para responderte');
    if (mail && email !== mail.toLowerCase()) fail('mail', 'Revisá el mail, parece incompleto');
    if (tel && !phone) fail('telefono', 'Poné código de área y número, sin el 0 ni el 15');
    if (consulta.length < 5) fail('consulta', 'Contanos un poco más');
    if (!/^[\w-]{16,40}$/.test(key)) fail('', 'Recargá la página y probá de nuevo');
    const was = db.get('SELECT ticket_id t FROM messages WHERE ext_id=?', 'web:' + key);
    if (was) return { caso: Number(was.t) };
    const id = db.tx(() => {
      const r = inbound({ channel: 'web', externalId: key, handle: email ?? '+' + phone, display: name, subject: consulta.split('\n')[0].slice(0, 90), body: consulta, extId: 'web:' + key, docs: doc ? [doc.value] : [] }), t = ticket(r.ticketId);
      db.run('UPDATE tickets SET email=?, phone=?, consulta=? WHERE id=?', email, phone, consulta.slice(0, 2000), t.id);
      db.run('UPDATE customers SET email=?, phone=?, company=? WHERE id=?', email, phone, company, t.customer_id);
      const de = { instagram: 'Instagram', whatsapp: 'WhatsApp', web: 'la web' }[s('de', 12)];
      event(t.id, null, `Completó el formulario${de ? ` desde ${de}` : ''}`); setArea(t, null, area);
      const servicio = TAGS.find(x => consulta.startsWith(x + ': ')); if (servicio) setTags(t, null, [servicio]);
      return t.id;
    });
    notify({ type: 'ticket', id });
    return { caso: Number(id), aviso: avisar(id) };
  }

  // Respuesta hecha fuera del CRM (desde Gmail o la app de Instagram): se suma al historial.
  function outboundEcho({ channel, externalId, body, extId, refs, at, files }) {
    if (extId && db.get('SELECT 1 FROM messages WHERE ext_id=?', extId)) return null;
    const t = channel === 'mail' ? byRefs(refs)
      : db.get('SELECT t.* FROM tickets t JOIN identities i ON i.id=t.identity_id WHERE i.channel=? AND i.external_id=? AND t.deleted IS NULL ORDER BY t.created DESC, t.id DESC LIMIT 1', channel, externalId);
    if (!t || t.deleted) return null;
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

  // A quien vino por el formulario se le responde por mail, si dejó uno.
  const conOf = t => t.channel !== 'web' ? connectors[t.channel] : t.email ? connectors.mail : null;
  const windowOpen = t => t.channel === 'mail' || t.channel === 'web' || now() - (t.last_in ?? 0) < DAY;

  async function reply(ticketId, user, { body, note = false, status, files }) {
    body = String(body ?? '').trim(); files = adjuntos(files);
    if (!body && !files.length) throw new AppError('Escribí un mensaje');
    if (body.length > 20000) throw new AppError('El mensaje es demasiado largo');
    if (status && !STATUS.includes(status)) throw new AppError('Estado inválido');
    const t = ticket(ticketId);
    if (t.deleted) throw new AppError('El caso está en Eliminados. Restauralo para seguir.');
    if (note) {
      db.tx(() => {
        saveFiles(db.run("INSERT INTO messages(ticket_id,kind,user_id,body,created) VALUES(?,'nota',?,?,?)", t.id, user.id, body, now()).lastInsertRowid, files);
        db.run('UPDATE tickets SET updated=? WHERE id=?', now(), t.id);
      });
      notify({ type: 'ticket', id: t.id });
      return { ok: true };
    }
    if (t.status === 'cerrado') throw new AppError('El ticket está cerrado. Reabrilo para responder.');
    if (files.length && t.channel !== 'mail' && t.channel !== 'web') throw new AppError('Los adjuntos salen solo por mail. Quitalos para responder por acá.');
    if (t.channel !== 'mail' && t.channel !== 'web' && new TextEncoder().encode(body).length > 1000) throw new AppError('Es muy largo para Instagram o WhatsApp (máximo 1000 caracteres; los acentos y emojis cuentan más). Partilo en dos.');
    const con = conOf(t);
    if (!con?.ready()) throw new AppError('Ese canal todavía no está conectado. Miralo en Canales.', 409);
    if (!windowOpen(t)) throw new AppError('Pasaron más de 24 h desde el último mensaje del cliente y Meta no deja responder por acá. Escribile por otro canal vinculado.', 409);
    const idt = db.get('SELECT * FROM identities WHERE id=?', t.identity_id);
    const mid = db.tx(() => {
      const mid = db.run("INSERT INTO messages(ticket_id,kind,user_id,body,status,created) VALUES(?,'out',?,?,'enviando',?)", t.id, user.id, body, now()).lastInsertRowid;
      saveFiles(mid, files); return mid;
    });
    try {
      const refs = db.all('SELECT ext_id FROM messages WHERE ticket_id=? AND ext_id IS NOT NULL ORDER BY created', t.id).map(r => r.ext_id);
      const ext = await con.send({ to: t.channel === 'web' ? t.email : idt.external_id, body, ticket: t, refs, files });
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
      if (p.area !== undefined) { if (!AREA.includes(p.area)) throw new AppError('Tipo inválido'); setArea(t, user, p.area); }
      if (p.tags !== undefined) setTags(t, user, p.tags);
      if (p.deleted !== undefined && !!p.deleted !== !!t.deleted) { db.run('UPDATE tickets SET deleted=? WHERE id=?', p.deleted ? now() : null, t.id); event(t.id, user.id, p.deleted ? 'Movido a Eliminados' : 'Restaurado'); }
      if (p.bulk !== undefined) db.run('UPDATE tickets SET bulk=? WHERE id=?', p.bulk ? 1 : 0, t.id);
      if (p.read) db.run('UPDATE tickets SET unread=0 WHERE id=?', t.id);
    });
    if (!(p.read && Object.keys(p).length === 1) || t.unread) notify({ type: 'ticket', id: t.id });
  }

  // Borrado definitivo: solo desde Eliminados.
  function purge(id) {
    const t = ticket(id);
    if (!t.deleted) throw new AppError('Primero movelo a Eliminados');
    const files = db.all('SELECT file FROM attachments WHERE message_id IN (SELECT id FROM messages WHERE ticket_id=?)', id);
    db.tx(() => {
      db.run('DELETE FROM attachments WHERE message_id IN (SELECT id FROM messages WHERE ticket_id=?)', id);
      for (const x of ['messages', 'events']) db.run(`DELETE FROM ${x} WHERE ticket_id=?`, id);
      db.run('DELETE FROM tickets WHERE id=?', id);
    });
    if (!guardar) for (const f of files) fs.rmSync(path.join(filesDir, f.file), { force: true });
    notify({ type: 'ticket', id });
  }

  // Une dos fichas: canales, tickets e historial pasan a `into`.
  function merge(into, from, user, why = '') {
    if (into === from) return;
    db.tx(() => {
      const a = customer(into), b = customer(from);
      if (a.cuit && b.cuit && a.cuit !== b.cuit) throw new AppError('Tienen CUIT distintos: no se pueden unir');
      if (a.dni && b.dni && a.dni !== b.dni) throw new AppError('Tienen DNI distintos: no se pueden unir');
      const ids = db.all('SELECT channel, handle FROM identities WHERE customer_id=?', b.id);
      db.run('UPDATE identities SET customer_id=? WHERE customer_id=?', a.id, b.id);
      db.run('UPDATE tickets SET customer_id=? WHERE customer_id=?', a.id, b.id);
      db.run('UPDATE events SET customer_id=? WHERE customer_id=?', a.id, b.id);
      db.run('DELETE FROM customers WHERE id=?', b.id);
      db.run('UPDATE customers SET cuit=COALESCE(cuit,?), dni=COALESCE(dni,?), email=COALESCE(email,?), phone=COALESCE(phone,?), company=CASE WHEN company=\'\' THEN ? ELSE company END, notes=TRIM(notes||char(10)||?, char(10)) WHERE id=?', b.cuit, b.dni, user ? b.email : null, user ? b.phone : null, b.company, b.notes, a.id);
      event(null, user?.id ?? null, `Se vinculó ${ids.map(i => `${i.channel}: ${i.handle}`).join(', ')} (ficha “${b.name}”)${why}`, a.id);
    });
  }

  function setDoc(customerId, value, user, confirm = false) {
    const c = customer(customerId), doc = parseDoc(value);
    if (!doc) throw new AppError('No es un CUIT ni un DNI válido. Revisá los números.');
    const { type, value: v } = doc, dni = type === 'cuit' ? dniOf(v) : v;
    if (c[type] === v) return { customerId: c.id };
    const other = db.get('SELECT * FROM customers WHERE id<>? AND (cuit=? OR dni=?)', c.id, v, dni);
    if (other && !confirm) throw new AppError(`El ${fmtDoc(v)} ya es de “${other.name}”`, 409, { conflict: { id: other.id, name: other.name, company: other.company, channels: db.all('SELECT channel, handle FROM identities WHERE customer_id=?', other.id) } });
    const id = db.tx(() => {
      let id;
      if (!other && c[type]) { // corregir un documento mal cargado
        db.run(`UPDATE customers SET ${type}=? WHERE id=?`, v, c.id);
        if (type === 'cuit' && c.dni === dniOf(c.cuit)) db.run('UPDATE customers SET dni=? WHERE id=?', dni, c.id);
        event(null, user.id, `${fmtDoc(c[type])} cambiado a ${fmtDoc(v)}`, c.id); id = c.id;
      } else id = linkDoc(c.id, v, user, false);
      if (!id) throw new AppError(`El ${fmtDoc(v)} choca con otro documento ya cargado. Revisá las dos fichas.`, 409);
      db.run("UPDATE cuit_hits SET state='aceptado' WHERE cuit=? AND identity_id IN (SELECT id FROM identities WHERE customer_id=?)", v, id);
      return id;
    });
    notify({ type: 'customer', id });
    return { customerId: id };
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
    const email = p.email === undefined ? c.email : String(p.email).trim() ? normMail(p.email) : null, phone = p.phone === undefined ? c.phone : String(p.phone).trim() ? normTel(p.phone) ?? (p.phone === c.phone ? c.phone : null) : null;
    if (p.email?.trim() && !email) throw new AppError('Ese mail no es válido');
    if (p.phone?.trim() && !phone) throw new AppError('Ese teléfono no es válido. Poné código de área y número, sin el 15.');
    db.run('UPDATE customers SET email=?, phone=? WHERE id=?', email, phone, id);
    db.run('UPDATE customers SET name=?, company=?, notes=? WHERE id=?', name.slice(0, 120), String(p.company ?? c.company).trim().slice(0, 120), String(p.notes ?? c.notes).slice(0, 5000), id);
    notify({ type: 'customer', id });
  }

  const like = q => `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const ACT = "t.deleted IS NULL AND t.bulk=0 AND t.status IN ('nuevo','abierto','pendiente')";
  const VIEWS = {
    activos: ACT,
    ventas: `${ACT} AND t.area='ventas'`, soporte: `${ACT} AND t.area='soporte'`, sinclas: `${ACT} AND t.area='sin'`,
    mios: `${ACT} AND t.assignee_id=:me`, sin: `${ACT} AND t.assignee_id IS NULL`, pendientes: `${ACT} AND t.status='pendiente'`,
    cerrados: "t.deleted IS NULL AND t.status IN ('resuelto','cerrado')",
    auto: "t.deleted IS NULL AND t.bulk=1 AND t.status IN ('nuevo','abierto','pendiente')",
    papelera: 't.deleted IS NOT NULL',
    // Tablero por estado: todo lo activo, y lo resuelto o cerrado en los últimos 30 días.
    tablero: `t.deleted IS NULL AND t.bulk=0 AND (t.status IN ('nuevo','abierto','pendiente') OR COALESCE(t.solved_at,t.updated)>:mes)`, todos: 't.deleted IS NULL',
  };
  function list({ view = 'activos', channel, q, me }) {
    q = String(q ?? '').trim();
    const cond = [q && view !== 'papelera' && view !== 'tablero' ? VIEWS.todos : VIEWS[view] ?? VIEWS.activos], a = {};
    if (/:me\b/.test(cond[0])) a.me = me;
    if (cond[0].includes(':mes')) a.mes = now() - 30 * DAY;
    if (channel) { cond.push('t.channel=:ch'); a.ch = channel; }
    if (q) {
      const d = q.replace(/[\s.\-]/g, '');
      a.q = like(q); a.id = Number(/^#?(\d{1,9})$/.exec(q)?.[1] ?? -1); a.d = /^\d{4,}$/.test(d) ? `%${d}%` : '-';
      cond.push("(t.id=:id OR t.subject LIKE :q ESCAPE '\\' OR c.name LIKE :q ESCAPE '\\' OR c.company LIKE :q ESCAPE '\\' OR i.handle LIKE :q ESCAPE '\\' OR c.cuit LIKE :d OR c.dni LIKE :d OR EXISTS(SELECT 1 FROM messages m WHERE m.ticket_id=t.id AND m.body LIKE :q ESCAPE '\\'))");
    }
    return db.all(`SELECT t.id,t.channel,t.subject,t.status,t.priority,t.unread,t.updated,t.created,t.assignee_id,t.area,t.tags,t.deleted,u.name assignee,c.id customer_id,c.name customer,c.company,c.cuit,c.dni,i.handle,
      (SELECT CASE kind WHEN 'out' THEN 'Vos: ' WHEN 'nota' THEN 'Nota: ' ELSE '' END||COALESCE(NULLIF(substr(body,1,140),''),'archivo adjunto') FROM messages m WHERE m.ticket_id=t.id ORDER BY created DESC,id DESC LIMIT 1) preview
      FROM tickets t JOIN customers c ON c.id=t.customer_id JOIN identities i ON i.id=t.identity_id LEFT JOIN users u ON u.id=t.assignee_id
      WHERE ${cond.join(' AND ')} ORDER BY t.updated DESC LIMIT ${view === 'tablero' ? 500 : 200}`, a).map(t => ({ ...t, tags: tagsDe(t) }));
  }
  function counts(me) {
    const o = {};
    for (const [k, w] of Object.entries(VIEWS)) if (k !== 'tablero') o[k] = db.get(`SELECT COUNT(*) n FROM tickets t WHERE ${w}`, ...(w.includes(':me') ? [{ me }] : [])).n;
    return o;
  }
  function detail(id) {
    const t = ticket(id);
    const messages = db.all('SELECT m.*, u.name user FROM messages m LEFT JOIN users u ON u.id=m.user_id WHERE ticket_id=? ORDER BY created,m.id', id);
    for (const m of messages) m.files = db.all('SELECT id,name,mime,size FROM attachments WHERE message_id=?', m.id);
    return {
      ticket: { ...t, tags: tagsDe(t), identity: db.get('SELECT * FROM identities WHERE id=?', t.identity_id), can_reply: windowOpen(t), connected: !!conOf(t)?.ready() },
      messages, events: db.all('SELECT e.*, u.name user FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE ticket_id=? ORDER BY created,e.id', id),
      customer: customerDetail(t.customer_id),
    };
  }
  function customerDetail(id) {
    const c = customer(id);
    return {
      ...c, cuit_fmt: fmtCuit(c.cuit), dni_fmt: fmtDni(c.dni),
      identities: db.all('SELECT * FROM identities WHERE customer_id=? ORDER BY id', id),
      tickets: db.all('SELECT t.id,t.channel,t.subject,t.status,t.priority,t.created,t.updated,u.name assignee FROM tickets t LEFT JOIN users u ON u.id=t.assignee_id WHERE customer_id=? AND t.deleted IS NULL ORDER BY t.updated DESC', id),
      events: db.all('SELECT e.*, u.name user FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE customer_id=? ORDER BY created DESC', id),
      hits: db.all(`SELECT h.identity_id,h.cuit,i.channel,i.handle,o.id other_id,o.name other_name FROM cuit_hits h JOIN identities i ON i.id=h.identity_id LEFT JOIN customers o ON (o.cuit=h.cuit OR o.dni=h.cuit)
        WHERE i.customer_id=? AND h.state='pendiente' AND h.cuit IS NOT ? AND h.cuit IS NOT ?`, id, c.cuit, c.dni).map(h => ({ ...h, cuit_fmt: fmtDoc(h.cuit) })),
    };
  }
  // Direcciones de mail del cliente: las que dejó en un caso o desde las que escribió. No cuentan las editadas a mano en la ficha.
  function correos(id) {
    customer(id);
    return [...new Set(db.all("SELECT lower(email) e FROM tickets WHERE customer_id=? AND deleted IS NULL AND email IS NOT NULL UNION SELECT lower(external_id) FROM identities WHERE customer_id=? AND channel='mail'", id, id).map(r => r.e.trim()).filter(e => /^[^\s@"\\]+@[^\s@"\\]+$/.test(e)))];
  }
  // Historial completo del cliente: todos los canales y tickets en un solo hilo.
  function timeline(id) {
    customer(id);
    const messages = db.all(`SELECT m.*, u.name user, t.channel, t.subject, i.handle FROM messages m JOIN tickets t ON t.id=m.ticket_id JOIN identities i ON i.id=t.identity_id LEFT JOIN users u ON u.id=m.user_id WHERE t.customer_id=? AND t.deleted IS NULL ORDER BY m.created,m.id`, id);
    for (const m of messages) m.files = db.all('SELECT id,name,mime,size FROM attachments WHERE message_id=?', m.id);
    return { messages, events: db.all('SELECT e.*, u.name user FROM events e LEFT JOIN users u ON u.id=e.user_id WHERE e.customer_id=? OR e.ticket_id IN (SELECT id FROM tickets WHERE customer_id=? AND deleted IS NULL) ORDER BY created,e.id', id, id) };
  }
  function customers(q) {
    q = String(q ?? '').trim(); const d = q.replace(/[\s.\-]/g, '');
    return db.all(`SELECT c.*, (SELECT COUNT(*) FROM tickets t WHERE t.customer_id=c.id AND t.deleted IS NULL) tickets, (SELECT group_concat(DISTINCT channel) FROM identities i WHERE i.customer_id=c.id) channels,
      (SELECT MAX(updated) FROM tickets t WHERE t.customer_id=c.id) last FROM customers c
      WHERE c.name LIKE :q ESCAPE '\\' OR c.company LIKE :q ESCAPE '\\' OR c.cuit LIKE :d OR c.dni LIKE :d OR EXISTS(SELECT 1 FROM identities i WHERE i.customer_id=c.id AND i.handle LIKE :q ESCAPE '\\')
      ORDER BY last DESC LIMIT 300`, { q: like(q), d: /^\d{4,}$/.test(d) ? `%${d}%` : '-' }).map(c => ({ ...c, cuit_fmt: fmtCuit(c.cuit), dni_fmt: fmtDni(c.dni) }));
  }
  // Una fila por caso, para el Excel de seguimiento.
  function rows() {
    return db.all(`SELECT t.*, COALESCE(t.email,c.email) email, COALESCE(t.phone,c.phone) phone, c.name, c.company, c.cuit, c.dni, i.handle, u.name assignee FROM tickets t JOIN customers c ON c.id=t.customer_id JOIN identities i ON i.id=t.identity_id LEFT JOIN users u ON u.id=t.assignee_id WHERE t.deleted IS NULL AND t.bulk=0 ORDER BY t.created DESC, t.id DESC`).map(t => {
      const said = db.all("SELECT body FROM messages WHERE ticket_id=? AND kind='in' ORDER BY created,id LIMIT 12", t.id).map(m => m.body.trim()).filter(b => b && !/^\D{0,8}[12]\D?$/.test(b));
      return { ...t, area: AREAS[t.area], tags: tagsDe(t).join(', '), consulta: t.consulta || (t.channel === 'mail' ? [t.subject, ...said] : said).join('\n').slice(0, 2000), nota: db.get("SELECT body FROM messages WHERE ticket_id=? AND kind='nota' ORDER BY created DESC,id DESC LIMIT 1", t.id)?.body ?? '', cuit: fmtCuit(t.cuit), dni: fmtDni(t.dni) };
    });
  }
  const msgStatus = (extId, status, error) => {
    const m = db.get('SELECT * FROM messages WHERE ext_id=?', extId);
    if (m) { db.run('UPDATE messages SET status=?, error=? WHERE id=?', status, error ?? null, m.id); notify({ type: 'ticket', id: m.ticket_id }); }
  };
  return { db, inbound, esDeUnCaso, form, outboundEcho, reply, update, purge, merge, setDoc, auto, setAuto, rows, unlink, dismissHit, editCustomer, list, counts, tags, detail, customerDetail, correos, timeline, customers, msgStatus };
}
