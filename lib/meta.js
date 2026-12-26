import crypto from 'node:crypto';
const MAX = 20 * 1024 * 1024;
const OK_HOST = /(^|\.)(fbcdn\.net|cdninstagram\.com|fbsbx\.com|facebook\.com|whatsapp\.net)$/;
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' };

export function validSignature(raw, header, secret) {
  if (!secret || !header) return false;
  const a = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex')), b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
async function call(url, token, opt = {}) {
  const r = await fetch(url, { ...opt, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message ?? `Meta respondió ${r.status}`);
  return j;
}
async function download(url, name, token) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !OK_HOST.test(u.hostname)) return null;
  const r = await fetch(u, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(30000) });
  if (!r.ok || Number(r.headers.get('content-length') ?? 0) > MAX) return null;
  const content = Buffer.from(await r.arrayBuffer());
  if (content.length > MAX) return null;
  const mime = (r.headers.get('content-type') ?? 'application/octet-stream').split(';')[0];
  return { name: /\.\w+$/.test(name) ? name : `${name}.${EXT[mime] ?? 'bin'}`, mime, content };
}
const LABEL = { image: 'Imagen', video: 'Video', audio: 'Audio', file: 'Archivo', share: 'Publicación compartida', ig_post: 'Publicación compartida', ig_reel: 'Reel compartido', reel: 'Reel compartido', story_mention: 'Te mencionó en una historia', story: 'Historia', document: 'Documento', sticker: 'Sticker', location: 'Ubicación', contacts: 'Contacto' };

export function createMeta(env, kv, log) {
  const V = env.META_VERSION || 'v27.0', IG = `https://graph.instagram.com/${V}`, WA = `https://graph.facebook.com/${V}`;
  let core;
  const igToken = () => kv.get('ig_token:' + crypto.createHash('sha256').update(env.IG_TOKEN ?? '').digest('hex').slice(0, 16)) ?? env.IG_TOKEN;
  const ig = { state: { status: env.IG_TOKEN && env.IG_APP_SECRET ? 'conectando' : 'sin configurar', detail: '', last: null } };
  const wa = { state: { status: env.WA_TOKEN && env.WA_PHONE_ID && env.WA_APP_SECRET ? 'conectando' : 'sin configurar', detail: '', last: null } };
  // Dos tipos de clave: las de "inicio de sesión unificado" van por graph.facebook.com con el id de la cuenta; las que empiezan con IG, por graph.instagram.com.
  const directa = () => /^IG/.test(igToken() ?? ''), igBase = () => directa() ? IG : WA, igCuenta = () => directa() ? 'me' : me.user_id;
  let me = null;

  async function check() {
    if (ig.state.status !== 'sin configurar') try {
      if (directa()) me = await call(`${IG}/me?fields=user_id,username`, igToken());
      else {
        const cs = env.IG_ID ? [{ id: env.IG_ID }] : (await call(`${WA}/me/assigned_instagram_accounts`, igToken())).data ?? [];
        if (cs.length !== 1) throw new Error(cs.length ? 'La clave ve más de una cuenta de Instagram: completá IG_ID' : 'La clave no tiene ninguna cuenta de Instagram asignada');
        me = { user_id: cs[0].id, username: (await call(`${WA}/${cs[0].id}?fields=username`, igToken())).username };
      }
      await call(`${igBase()}/${igCuenta()}/subscribed_apps?subscribed_fields=messages`, igToken(), { method: 'POST' });
      Object.assign(ig.state, { status: 'conectado', detail: '@' + me.username });
      if (directa() && Date.now() - Number(kv.get('ig_refresh') ?? 0) > 7 * 864e5) try {
        const j = await call(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(igToken())}`, igToken());
        kv.set('ig_token:' + crypto.createHash('sha256').update(env.IG_TOKEN).digest('hex').slice(0, 16), j.access_token); kv.set('ig_refresh', String(Date.now()));
      } catch { log('instagram: el token todavía no se puede renovar (necesita 24 h)'); }
    } catch (e) { Object.assign(ig.state, { status: 'error', detail: e.message }); log('instagram: ' + e.message); }
    if (wa.state.status !== 'sin configurar') try {
      const p = await call(`${WA}/${env.WA_PHONE_ID}?fields=display_phone_number`, env.WA_TOKEN);
      Object.assign(wa.state, { status: 'conectado', detail: p.display_phone_number });
    } catch (e) { Object.assign(wa.state, { status: 'error', detail: e.message }); log('whatsapp: ' + e.message); }
  }

  async function igEvent(ev, account) {
    const m = ev.message;
    if (!m?.mid || m.is_deleted) return;
    const who = m.is_echo ? ev.recipient?.id : ev.sender?.id;
    if (!who || who === account) return;
    const files = [], extra = [];
    for (const a of m.attachments ?? []) {
      extra.push(`[${LABEL[a.type] ?? 'Adjunto'}]`);
      if (a.payload?.url) try { const f = await download(a.payload.url, a.type); if (f) files.push(f); } catch (e) { log('adjunto ig: ' + e.message); }
    }
    const body = [m.text, ...extra].filter(Boolean).join('\n') || '[Mensaje no disponible: abrilo en Instagram]';
    const base = { channel: 'instagram', externalId: String(who), extId: m.mid, body, at: ev.timestamp, files };
    if (m.is_echo) return core.outboundEcho(base);
    let p = {};
    if (!core.db.get("SELECT 1 FROM identities WHERE channel='instagram' AND external_id=? AND handle LIKE '@%'", String(who)))
      try { p = await call(`${igBase()}/${who}?fields=name,username`, igToken()); } catch (e) { log('perfil ig: ' + e.message); }
    core.inbound({ ...base, handle: p.username ? '@' + p.username : undefined, display: p.name || undefined });
    ig.state.last = Date.now();
  }
  async function waValue(v) {
    if (String(v.metadata?.phone_number_id) !== String(env.WA_PHONE_ID)) return;
    for (const s of v.statuses ?? []) if (s.status === 'failed') core.msgStatus(s.id, 'error', s.errors?.[0]?.title ?? 'WhatsApp no lo entregó');
    for (const m of v.messages ?? []) {
      if (m.type === 'reaction') continue;
      const media = m[m.type], files = [];
      if (media?.id) try {
        const i = await call(`${WA}/${media.id}`, env.WA_TOKEN);
        const f = await download(i.url, media.filename ?? m.type, env.WA_TOKEN); if (f) files.push(f);
      } catch (e) { log('adjunto wa: ' + e.message); }
      const body = m.text?.body ?? m.button?.text ?? [`[${LABEL[m.type] ?? 'Mensaje'}]`, media?.caption].filter(Boolean).join('\n');
      core.inbound({ channel: 'whatsapp', externalId: m.from, handle: '+' + m.from, display: v.contacts?.find(c => c.wa_id === m.from)?.profile?.name, body, extId: m.id, at: Number(m.timestamp) * 1000, files });
      wa.state.last = Date.now();
    }
  }
  // Se guarda el aviso antes de contestarle a Meta: si el CRM se corta, se procesa al volver.
  let running = false;
  async function drain() {
    if (running) return; running = true;
    try {
      for (let r; (r = core.db.get("SELECT k,v FROM kv WHERE k LIKE 'hook:%' ORDER BY k LIMIT 1"));) {
        try {
          const p = JSON.parse(r.v);
          for (const e of p.entry ?? []) {
            if (p.object === 'instagram') for (const x of e.messaging ?? []) await igEvent(x, String(e.id));
            if (p.object === 'whatsapp_business_account') for (const c of e.changes ?? []) if (c.field === 'messages') await waValue(c.value);
          }
        } catch (e) { log('webhook: ' + e.message); }
        core.db.run('DELETE FROM kv WHERE k=?', r.k);
      }
    } finally { running = false; }
  }
  ig.ready = () => ig.state.status === 'conectado';
  ig.send = async ({ to, body }) => (await call(`${igBase()}/${igCuenta()}/messages`, igToken(), { method: 'POST', body: JSON.stringify({ recipient: { id: to }, message: { text: body } }) })).message_id;
  wa.ready = () => wa.state.status === 'conectado';
  wa.send = async ({ to, body }) => (await call(`${WA}/${env.WA_PHONE_ID}/messages`, env.WA_TOKEN, { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { body } }) })).messages?.[0]?.id;
  // Fuera de una charla abierta, WhatsApp solo deja mandar plantillas aprobadas por Meta.
  wa.notice = async ({ to, ticket }) => {
    if (!env.WA_PLANTILLA_AVISO) throw new Error('falta la plantilla aprobada por Meta (WA_PLANTILLA_AVISO)');
    await call(`${WA}/${env.WA_PHONE_ID}/messages`, env.WA_TOKEN, { method: 'POST', body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template', template: { name: env.WA_PLANTILLA_AVISO, language: { code: env.WA_PLANTILLA_IDIOMA || 'es_AR' }, components: [{ type: 'body', parameters: [{ type: 'text', text: String(ticket.id) }] }] } }) });
  };
  return {
    ig, wa,
    start(c) { core = c; check(); drain(); setInterval(check, 6 * 36e5).unref(); },
    verify: q => env.META_VERIFY_TOKEN && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === env.META_VERIFY_TOKEN ? q.get('hub.challenge') : null,
    accept(channel, raw, sig) {
      if (!validSignature(raw, sig, channel === 'instagram' ? env.IG_APP_SECRET : env.WA_APP_SECRET)) return false;
      const p = JSON.parse(raw);
      if (p.object !== (channel === 'instagram' ? 'instagram' : 'whatsapp_business_account')) return true;
      kv.set(`hook:${Date.now()}:${crypto.randomUUID()}`, raw.toString());
      drain(); return true;
    },
  };
}
