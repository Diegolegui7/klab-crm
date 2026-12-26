import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';

const MAX = 20 * 1024 * 1024;
const dirs = l => (l ?? []).map(a => (a.address ?? '').toLowerCase());
const PUBLICOS = /^(gmail|googlemail|hotmail|outlook|live|yahoo)\./;
// Un mail es del cliente solo si su dirección exacta figura en el sobre (la búsqueda de IMAP también acierta por partes).
export const esDelCliente = (e, quien) => [...dirs(e?.from), ...dirs(e?.to), ...dirs(e?.cc)].some(a => quien.includes(a));
// Las direcciones propias nunca se buscan: mostrarían mails internos del equipo.
export const ajenas = (lista, user) => { const dom = user.toLowerCase().split('@')[1]; return lista.filter(a => a !== user.toLowerCase() && (PUBLICOS.test(dom) || a.split('@')[1] !== dom)); };
// Un mail nuevo puede abrir un caso si lo manda la persona misma: ni el equipo, ni un aviso (como el del formulario de la web) que solo la pone en "responder a".
export const abreCaso = (e, user) => { const de = dirs(e?.from)[0], a = dirs(e?.replyTo)[0]; return !!de && (!a || a === de) && ajenas([de], user).length > 0; };
export function createMail(env, kv, log) {
  const user = env.MAIL_USER, pass = env.MAIL_PASS?.replace(/\s/g, '');
  const state = { status: user && pass ? 'conectando' : 'sin configurar', detail: '', last: null };
  let core, client, todos, stop = false;
  const smtp = user && pass ? nodemailer.createTransport({ host: env.SMTP_HOST || 'smtp.gmail.com', port: Number(env.SMTP_PORT || 465), secure: Number(env.SMTP_PORT || 465) === 465, requireTLS: true, auth: { user, pass } }) : null;

  async function handle(source, sent) {
    const m = await simpleParser(source, { skipImageLinks: true });
    const refs = [m.inReplyTo, ...[m.references ?? []].flat().reverse()].filter(Boolean);
    const files = m.attachments.filter(a => a.size <= MAX && !a.related).map(a => ({ name: a.filename, mime: a.contentType, content: a.content }));
    const base = { channel: 'mail', extId: m.messageId, refs, body: (m.text ?? '').trim(), at: Math.min(m.date?.getTime() || Date.now(), Date.now()), files };
    if (sent) return core.outboundEcho(base);
    const from = (m.replyTo ?? m.from)?.value?.[0] ?? m.from?.value?.[0];
    if (!from?.address || from.address.toLowerCase() === user.toLowerCase()) return;
    const h = m.headers, auto = String(h.get('auto-submitted') ?? 'no').toLowerCase();
    const bulk = auto !== 'no' || /bulk|list|junk/i.test(String(h.get('precedence') ?? '')) || h.has('list') || h.has('list-unsubscribe');
    // Las respuestas automáticas y los boletines no abren casos, aunque vengan de un contacto.
    if (bulk && !core.esDeUnCaso({ refs, subject: m.subject, from: from.address.toLowerCase() })) return;
    core.inbound({ ...base, externalId: from.address.toLowerCase(), handle: from.address.toLowerCase(), display: from.name, subject: m.subject || 'Sin asunto', bulk });
  }

  async function sync(path, sent) {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      // La versión 2 vuelve a mirar los últimos días de la entrada, por los mails de contactos que antes se salteaban.
      const key = `imap${sent ? '' : '2'}:${user}:${path}`, saved = JSON.parse(kv.get(key) ?? 'null'), v = String(client.mailbox.uidValidity);
      let uids;
      if (saved?.v === v) uids = (await client.search({ uid: `${saved.uid + 1}:*` }, { uid: true }) || []).filter(u => u > saved.uid);
      else uids = await client.search({ since: new Date(Date.now() - Number(env.MAIL_DIAS || 7) * 864e5) }, { uid: true }) || [];
      let last = saved?.v === v ? saved.uid : 0;
      for (const uid of uids.sort((a, b) => a - b)) {
        // Primero solo el sobre (remitente, asunto y a qué responde): el contenido se baja únicamente si es de un caso o de un contacto.
        const top = await client.fetchOne(String(uid), { envelope: true, headers: ['references'] }, { uid: true }), e = top?.envelope;
        const refs = `${e?.inReplyTo ?? ''} ${top?.headers ?? ''}`.match(/<[^<>\s]+>/g) ?? [];
        const from = sent ? '' : ((e?.replyTo?.[0] ?? e?.from?.[0])?.address ?? '').toLowerCase();
        const at = sent || !abreCaso(e, user) ? 0 : Math.min(new Date(e.date ?? Date.now()).getTime() || Date.now(), Date.now());
        const msg = e && core.esDeUnCaso({ refs, subject: sent ? '' : e.subject, from, at }) ? await client.fetchOne(String(uid), { source: true }, { uid: true }) : null;
        if (msg?.source) try { await handle(msg.source, sent); } catch (e) { log(`mail ${uid}: ${e.message}`); }
        last = uid; kv.set(key, JSON.stringify({ v, uid: last }));
      }
    } finally { lock.release(); }
  }

  // Historial: se consulta en Gmail en el momento y no se guarda nada en el CRM.
  async function enCarpeta(fn) {
    if (state.status !== 'conectado' || !client?.usable) throw new Error('El mail no está conectado en este momento. Probá de nuevo en un minuto.');
    todos ??= (await client.list()).find(b => b.specialUse === '\\All')?.path ?? 'INBOX';
    const lock = await client.getMailboxLock(todos, { readOnly: true });
    try { return await fn(); } finally { lock.release(); }
  }
  async function historial(lista) {
    const quien = ajenas(lista, user ?? ''); if (!quien.length) return [];
    return enCarpeta(async () => {
      const uids = await client.search({ or: quien.flatMap(a => [{ from: a }, { to: a }, { cc: a }]) }, { uid: true }) || [], r = [];
      const ult = uids.sort((a, b) => b - a).slice(0, 60);
      if (ult.length) for await (const m of client.fetch(ult.join(','), { envelope: true, internalDate: true }, { uid: true })) {
        const e = m.envelope; if (!esDelCliente(e, quien)) continue;
        const de = e.from?.[0];
        r.push({ uid: m.uid, subject: e.subject || 'Sin asunto', nuestro: !quien.includes((de?.address ?? '').toLowerCase()), de: de?.name || de?.address || '', at: new Date(e.date ?? m.internalDate).getTime() });
      }
      return r.sort((a, b) => b.at - a.at);
    });
  }
  async function leer(lista, uid) {
    const quien = ajenas(lista, user ?? '');
    return enCarpeta(async () => {
      // Se comprueba otra vez que el mail sea de este cliente: el número solo no alcanza para abrirlo.
      const top = quien.length && await client.fetchOne(String(uid), { envelope: true }, { uid: true });
      if (!top || !esDelCliente(top.envelope, quien)) return null;
      const m = await simpleParser((await client.fetchOne(String(uid), { source: true }, { uid: true })).source, { skipImageLinks: true });
      return { body: (m.text ?? '').trim() || 'Este mail no tiene texto.', files: m.attachments.filter(a => !a.related).map(a => a.filename || 'Archivo sin nombre') };
    });
  }

  async function loop() {
    while (!stop) {
      try {
        client = new ImapFlow({ host: env.IMAP_HOST || 'imap.gmail.com', port: 993, secure: true, auth: { user, pass }, logger: false });
        client.on('error', () => {});
        await client.connect();
        const sentBox = (await client.list()).find(b => b.specialUse === '\\Sent')?.path;
        while (!stop && client.usable) {
          await sync('INBOX', false);
          if (sentBox) await sync(sentBox, true);
          Object.assign(state, { status: 'conectado', detail: user, last: Date.now() });
          await new Promise(r => setTimeout(r, 20000));
        }
      } catch (e) {
        Object.assign(state, { status: 'error', detail: e.authenticationFailed ? 'Google rechazó el usuario o la contraseña de aplicación' : e.message });
        log(`mail: ${state.detail}`);
      }
      try { client?.close(); } catch {}
      if (!stop) await new Promise(r => setTimeout(r, 60000));
    }
  }
  return {
    state, start(c) { core = c; if (smtp) loop(); }, stop() { stop = true; client?.close(); },
    historial, leer,
    ready: () => !!smtp && state.status === 'conectado',
    async notice({ to, subject, body }) {
      await smtp.sendMail({ from: { name: env.MAIL_NOMBRE || 'Klab Soft', address: user }, to: { name: '', address: to }, subject, text: body, headers: { 'Auto-Submitted': 'auto-generated' } });
    },
    async send({ to, body, ticket, refs, files = [] }) {
      const subject = `${/^re:/i.test(ticket.subject) ? '' : 'Re: '}${ticket.subject.replace(/\s*\[#\d+\]/, '')} [#${ticket.id}]`;
      const r = await smtp.sendMail({ from: { name: env.MAIL_NOMBRE || 'Klab Soft', address: user }, to, subject, text: body, inReplyTo: refs.at(-1), references: refs.slice(-20), attachments: files.map(f => ({ filename: f.name, contentType: f.mime, content: Buffer.from(f.content) })) });
      return r.messageId;
    },
  };
}
