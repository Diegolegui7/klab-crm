import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';

const MAX = 20 * 1024 * 1024;
export function createMail(env, kv, log) {
  const user = env.MAIL_USER, pass = env.MAIL_PASS?.replace(/\s/g, '');
  const state = { status: user && pass ? 'conectando' : 'sin configurar', detail: '', last: null };
  let core, client, stop = false;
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
    core.inbound({ ...base, externalId: from.address.toLowerCase(), handle: from.address.toLowerCase(), display: from.name, subject: m.subject || 'Sin asunto', bulk });
  }

  async function sync(path, sent) {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const key = `imap:${user}:${path}`, saved = JSON.parse(kv.get(key) ?? 'null'), v = String(client.mailbox.uidValidity);
      let uids;
      if (saved?.v === v) uids = (await client.search({ uid: `${saved.uid + 1}:*` }, { uid: true }) || []).filter(u => u > saved.uid);
      else uids = await client.search({ since: new Date(Date.now() - Number(env.MAIL_DIAS || 7) * 864e5) }, { uid: true }) || [];
      let last = saved?.v === v ? saved.uid : 0;
      for (const uid of uids.sort((a, b) => a - b)) {
        // Primero solo el sobre (remitente, asunto y a qué responde): el contenido se baja únicamente si es de un caso.
        const top = await client.fetchOne(String(uid), { envelope: true, headers: ['references'] }, { uid: true }), e = top?.envelope;
        const refs = `${e?.inReplyTo ?? ''} ${top?.headers ?? ''}`.match(/<[^<>\s]+>/g) ?? [];
        const from = sent ? '' : ((e?.replyTo?.[0] ?? e?.from?.[0])?.address ?? '').toLowerCase();
        const msg = e && core.esDeUnCaso({ refs, subject: sent ? '' : e.subject, from }) ? await client.fetchOne(String(uid), { source: true }, { uid: true }) : null;
        if (msg?.source) try { await handle(msg.source, sent); } catch (e) { log(`mail ${uid}: ${e.message}`); }
        last = uid; kv.set(key, JSON.stringify({ v, uid: last }));
      }
    } finally { lock.release(); }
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
    ready: () => !!smtp && state.status === 'conectado',
    async notice({ to, subject, body }) {
      await smtp.sendMail({ from: { name: env.MAIL_NOMBRE || 'Klab Soft', address: user }, to: { name: '', address: to }, subject, text: body, headers: { 'Auto-Submitted': 'auto-generated' } });
    },
    async send({ to, body, ticket, refs }) {
      const subject = `${/^re:/i.test(ticket.subject) ? '' : 'Re: '}${ticket.subject.replace(/\s*\[#\d+\]/, '')} [#${ticket.id}]`;
      const r = await smtp.sendMail({ from: { name: env.MAIL_NOMBRE || 'Klab Soft', address: user }, to, subject, text: body, inReplyTo: refs.at(-1), references: refs.slice(-20) });
      return r.messageId;
    },
  };
}
