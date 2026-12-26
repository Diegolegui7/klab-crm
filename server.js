import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { openDb } from './lib/db.js';
import { createCore, AppError } from './lib/core.js';
import { createMail } from './lib/mail.js';
import { createMeta } from './lib/meta.js';
import { seed, simulate, mailsDemo } from './lib/seed.js';
import { toXlsx } from './lib/excel.js';

const DIR = path.dirname(fileURLToPath(import.meta.url)), DEMO = process.argv.includes('--demo');
const envFile = path.join(DIR, '.env');
if (!DEMO && fs.existsSync(envFile)) process.loadEnvFile(envFile);
const env = DEMO ? { PORT: process.env.PORT } : process.env;
const PORT = Number(env.PORT || (DEMO ? 4181 : 4180)), DATA = env.DATA_DIR || path.join(DIR, 'data', DEMO ? 'demo' : 'real');
const PUBLICA = (env.URL_PUBLICA || env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, ''), HTTPS = PUBLICA.startsWith('https:');
if (DEMO) fs.rmSync(DATA, { recursive: true, force: true });
const db = openDb(path.join(DATA, 'crm.db')), filesDir = path.join(DATA, 'adjuntos');
const log = m => console.log(new Date().toLocaleTimeString('es-AR'), m);
const kv = { get: k => db.get('SELECT v FROM kv WHERE k=?', k)?.v, set: (k, v) => db.run('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v) };
const scrypt = promisify(crypto.scrypt);
const hash = async p => { const s = crypto.randomBytes(16); return `${s.toString('hex')}:${(await scrypt(p, s, 64)).toString('hex')}`; };
const verify = async (p, h) => { const [s, k] = h.split(':'); return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 64), Buffer.from(k, 'hex')); };
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

const clients = new Set();
// Excel de seguimiento: se reescribe solo con cada cambio. Si está abierto, reintenta.
const excelFile = env.EXCEL_RUTA || path.join(DATA, 'Seguimiento de clientes.xlsx');
let excelTimer;
const excelSoon = (ms = 3000) => { clearTimeout(excelTimer); excelTimer = setTimeout(() => { try { fs.writeFileSync(excelFile, toXlsx(core.rows())); } catch (e) { if (!/EBUSY|EPERM|EACCES/.test(e.code)) log('excel: ' + e.message); excelSoon(30000); } }, ms); };
const notify = e => { if (!DEMO) excelSoon(); for (const r of clients) r.write(`data: ${JSON.stringify(e)}\n\n`); };
// Copia diaria de la base, completa y consistente. Se guardan las últimas 14.
function backup() {
  try {
    const dir = path.join(DATA, 'copias'), file = path.join(dir, `crm-${new Date().toISOString().slice(0, 10)}.db`);
    fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(file)) { db.run('VACUUM INTO ?', file + '.tmp'); fs.renameSync(file + '.tmp', file); }
    for (const f of fs.readdirSync(dir).filter(f => /^crm-[\d-]+\.db$/.test(f)).sort().slice(0, -14)) fs.rmSync(path.join(dir, f));
  } catch (e) { log('copia de seguridad: ' + e.message); fs.rmSync(path.join(DATA, 'copias', `crm-${new Date().toISOString().slice(0, 10)}.db.tmp`), { force: true }); }
}
const mail = createMail(env, kv, log), meta = createMeta(env, kv, log);
let n = 0;
const fake = d => ({ state: { status: 'conectado', detail: d + ' (simulado)', last: Date.now() }, ready: () => true, notice: async () => {}, send: async () => `demo-out-${Date.now()}-${n++}` });
const connectors = DEMO ? { mail: { ...fake('comercial@klabsoftware.com'), ...mailsDemo }, instagram: fake('@klab.soft'), whatsapp: fake('WhatsApp') } : { mail, instagram: meta.ig, whatsapp: meta.wa };
const clock = { off: 0 };
const core = createCore(db, { filesDir, ownCuit: env.CUIT_PROPIO, connectors, notify, now: () => Date.now() - clock.off, azar: DEMO ? null : () => crypto.randomInt(20000, 100000) });
let demoUser;
if (DEMO) {
  for (const [name, admin] of [['Diego', 1], ['Mateo', 0], ['Fede', 0]]) db.run('INSERT INTO users(name,email,pass,admin) VALUES(?,?,?,?)', name, `${name.toLowerCase()}@demo.example`, 'x', admin);
  const u = db.all('SELECT * FROM users'); demoUser = u[0]; seed(core, u, clock);
} else { mail.start(core); meta.start(core); excelSoon(); backup(); setInterval(backup, 36e5).unref(); }
const setupCode = !DEMO && !db.get('SELECT 1 FROM users') ? crypto.randomBytes(12).toString('hex') : null;

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" };
const send = (res, code, data, h = {}) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...h }); res.end(JSON.stringify(data)); };
async function rawBody(req, max = 1e6) {
  const parts = []; let size = 0;
  for await (const c of req) { if ((size += c.length) > max) throw new AppError('Demasiado grande', 413); parts.push(c); }
  return Buffer.concat(parts);
}
const cookie = req => /(?:^|;\s*)klab=([a-f0-9]{64})/.exec(req.headers.cookie ?? '')?.[1];
function auth(req) {
  if (DEMO) return demoUser;
  const t = cookie(req);
  return t && db.get('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1', sha(t), Date.now());
}
function login(res, user) {
  const t = crypto.randomBytes(32).toString('hex');
  db.run('DELETE FROM sessions WHERE expires<?', Date.now());
  db.run('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)', sha(t), user.id, Date.now() + 14 * 864e5);
  send(res, 200, { ok: true }, { 'Set-Cookie': `klab=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1209600${HTTPS ? '; Secure' : ''}` });
}
const larga = p => { if (String(p ?? '').length < 10) throw new AppError('La contraseña necesita al menos 10 caracteres'); };
// Cambia la contraseña y cierra las sesiones abiertas de esa persona, salvo la que se indique.
async function cambiarClave(u, p, sigue = '') {
  larga(p); const h = await hash(String(p));
  db.tx(() => { db.run('UPDATE users SET pass=? WHERE id=?', h, u.id); db.run('DELETE FROM sessions WHERE user_id=? AND token<>?', u.id, sigue); });
  tries.delete(u.email); for (const [k, v] of claves) if (v.id === u.id) claves.delete(k);
}
async function newUser(b, admin) {
  const name = String(b.name ?? '').trim().slice(0, 60), email = String(b.email ?? '').trim().toLowerCase();
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) throw new AppError('Completá nombre y mail');
  larga(b.password);
  if (db.get('SELECT 1 FROM users WHERE email=?', email)) throw new AppError('Ya existe alguien con ese mail', 409);
  const h = await hash(String(b.password));
  return db.get('SELECT * FROM users WHERE id=?', db.run('INSERT INTO users(name,email,pass,admin) VALUES(?,?,?,?)', name, email, h, admin ? 1 : 0).lastInsertRowid);
}
// Freno del formulario público: por conexión y en total.
const envios = new Map(); let total = { n: 0, at: 0 };
function frenar(req) {
  const ip = (PUBLICA && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress, now = Date.now();
  if (now - total.at > 36e5) { total = { n: 0, at: now }; envios.clear(); }
  const n = (envios.get(ip) ?? 0) + 1; envios.set(ip, n);
  if (n > 20 || ++total.n > 400) throw new AppError('Recibimos muchos envíos seguidos. Probá de nuevo en un rato.', 429);
}
// El formulario de la web de Klab está en otro dominio: solo desde ahí se acepta, y solo para enviar consultas.
const SITIOS = new Set(['https://klabsoftware.com.ar', 'https://www.klabsoftware.com.ar']);
const tries = new Map(), claves = new Map(); // claves: enlaces para elegir una contraseña nueva, de un solo uso y por 30 minutos
function olvide(email) {
  const u = db.get('SELECT * FROM users WHERE email=? AND active=1', email), now = Date.now(), porMail = mail.ready();
  for (const [k, v] of claves) if (v.vence < now) claves.delete(k);
  // Un pedido cada 2 minutos por persona. La respuesta es siempre igual: no dice si el mail existe.
  if (u && ![...claves.values()].some(v => v.id === u.id && now - v.at < 12e4)) {
    const t = crypto.randomBytes(32).toString('hex'), link = `${PUBLICA || `http://localhost:${PORT}`}/#clave=${t}`;
    if (porMail || u.admin) claves.set(sha(t), { id: u.id, at: now, vence: now + 18e5 });
    if (porMail) mail.notice({ to: u.email, subject: 'Elegí una contraseña nueva para Klab CRM', body: `Hola ${u.name}:\n\nPara elegir una contraseña nueva entrá a este enlace. Sirve una sola vez y vence en 30 minutos.\n\n${link}\n\nSi no lo pediste vos, no hagas nada: tu contraseña sigue igual.` }).catch(e => log('contraseña: ' + e.message));
    // Sin mail conectado, el enlace de un administrador sale en los registros del servidor, que solo ve quien lo administra.
    else if (u.admin) log(`${u.name} pidió una contraseña nueva. Sirve una vez, por 30 minutos: ${link}`);
  }
  return { por: porMail ? 'mail' : 'admin' };
}
const dummy = await hash('x');

async function api(req, res, url) {
  const p = url.pathname.slice(5).split('/'), m = req.method, q = url.searchParams, id = Number(p[1]);
  if (p.length === 1 && p[0] === 'consulta' && SITIOS.has(req.headers.origin)) {
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin); res.setHeader('Vary', 'Origin');
    if (m === 'OPTIONS') return send(res, 200, {}, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'content-type,x-klab', 'Access-Control-Max-Age': '86400' });
  }
  if (m !== 'GET' && req.headers['x-klab'] !== '1') throw new AppError('Pedido inválido', 403);
  const body = async max => { try { return JSON.parse((await rawBody(req, max)).toString() || '{}') ?? {}; } catch (e) { throw e instanceof AppError ? e : new AppError('Datos inválidos'); } };
  const is = (...r) => r.length === p.length + 1 && r[0] === m && r.slice(1).every((x, i) => x === ':id' ? /^\d+$/.test(p[i]) : x === p[i]);
  if (is('POST', 'consulta')) {
    const b = await body(); frenar(req);
    if (b.web) return send(res, 200, { caso: 0 }); // casilla oculta: solo la completan los robots
    return send(res, 200, { caso: core.form(b).caso });
  }
  const user = auth(req);
  if (is('GET', 'me')) return send(res, 200, { user: user ? { id: user.id, name: user.name, admin: !!user.admin } : null, setup: !db.get('SELECT 1 FROM users'), demo: DEMO, casilla: user ? env.MAIL_USER || null : undefined });
  if (is('POST', 'setup')) {
    const b = await body();
    if (!setupCode || db.get('SELECT 1 FROM users') || b.code !== setupCode) throw new AppError('Abrí el enlace que aparece en la ventana del CRM', 403);
    return login(res, await newUser(b, true));
  }
  if (is('POST', 'login')) {
    const b = await body(), email = String(b.email ?? '').trim().toLowerCase(), t = tries.get(email);
    if (tries.size > 5000) tries.clear();
    if (t && t.n >= 8 && Date.now() - t.at < 15 * 6e4) throw new AppError('Demasiados intentos. Probá en 15 minutos.', 429);
    const u = db.get('SELECT * FROM users WHERE email=? AND active=1', email);
    if (!await verify(String(b.password ?? ''), u?.pass ?? dummy) || !u) { tries.set(email, { n: (t && Date.now() - t.at < 15 * 6e4 ? t.n : 0) + 1, at: Date.now() }); throw new AppError('Mail o contraseña incorrectos', 401); }
    tries.delete(email); return login(res, u);
  }
  if (is('POST', 'olvide') && !DEMO) return send(res, 200, olvide(String((await body()).email ?? '').trim().toLowerCase()));
  if (is('POST', 'clave') && !DEMO) {
    const b = await body(), k = sha(String(b.code ?? '')), c = claves.get(k), u = c && c.vence > Date.now() && db.get('SELECT * FROM users WHERE id=? AND active=1', c.id);
    if (!u) throw new AppError('Este enlace ya se usó o venció. Pedí uno nuevo desde "Olvidé mi contraseña".', 400);
    larga(b.password); claves.delete(k); await cambiarClave(u, b.password); return login(res, u);
  }
  if (!user) throw new AppError('Iniciá sesión', 401);
  if (is('POST', 'logout')) { db.run('DELETE FROM sessions WHERE token=?', sha(cookie(req) ?? '')); return send(res, 200, { ok: true }, { 'Set-Cookie': 'klab=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }); }
  if (is('GET', 'stream')) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', ...SEC }); res.write(': ok\n\n'); clients.add(res);
    const i = setInterval(() => res.write(': \n\n'), 25000); req.on('close', () => { clearInterval(i); clients.delete(res); }); return;
  }
  if (is('GET', 'tickets')) return send(res, 200, { tickets: core.list({ view: q.get('view') ?? undefined, channel: q.get('channel'), q: q.get('q'), me: user.id }), counts: core.counts(user.id) });
  if (is('GET', 'tickets', ':id')) return send(res, 200, core.detail(id));
  if (is('PATCH', 'tickets', ':id')) { core.update(id, user, await body()); return send(res, 200, { ok: true }); }
  if (is('DELETE', 'tickets', ':id')) { if (!user.admin) throw new AppError('Solo un administrador puede borrar para siempre', 403); core.purge(id); return send(res, 200, { ok: true }); }
  if (is('POST', 'tickets', ':id', 'reply')) return send(res, 200, await core.reply(id, user, await body(21.5e6)));
  if (is('GET', 'tags')) return send(res, 200, core.tags());
  if (is('GET', 'customers')) return send(res, 200, core.customers(q.get('q')));
  if (is('GET', 'customers', ':id')) return send(res, 200, core.customerDetail(id));
  if (is('GET', 'customers', ':id', 'timeline')) return send(res, 200, core.timeline(id));
  if (is('GET', 'customers', ':id', 'mails') || is('GET', 'customers', ':id', 'mails', ':id')) {
    const lista = core.correos(id); let r;
    try { r = p[3] ? await connectors.mail.leer(lista, Number(p[3])) : { direcciones: lista, mails: await connectors.mail.historial(lista) }; }
    catch (e) { log('historial: ' + e.message); throw new AppError(/no está conectado/.test(e.message) ? e.message : 'No se pudo consultar Gmail. Probá de nuevo en un minuto.', 503); }
    if (!r) throw new AppError('No existe ese mail', 404);
    return send(res, 200, r);
  }
  if (is('PATCH', 'customers', ':id')) { core.editCustomer(id, await body()); return send(res, 200, { ok: true }); }
  if (is('POST', 'customers', ':id', 'doc')) { const b = await body(); return send(res, 200, core.setDoc(id, b.doc, user, b.confirm === true)); }
  if (is('GET', 'auto')) return send(res, 200, core.auto());
  if (is('PATCH', 'auto')) { if (!user.admin) throw new AppError('Solo un administrador puede cambiar esto', 403); return send(res, 200, core.setAuto(await body())); }
  if (is('GET', 'excel')) { const x = toXlsx(core.rows()); res.writeHead(200, { ...SEC, 'Cache-Control': 'no-store', 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="Seguimiento de clientes.xlsx"' }); return res.end(x); }
  if (is('POST', 'identities', ':id', 'unlink')) return send(res, 200, core.unlink(id, user));
  if (is('POST', 'identities', ':id', 'dismiss')) { core.dismissHit(id, String((await body()).cuit)); return send(res, 200, { ok: true }); }
  if (is('GET', 'users')) return send(res, 200, db.all('SELECT id,name,email,admin,active FROM users ORDER BY name'));
  if (is('GET', 'channels')) return send(res, 200, { ...Object.fromEntries(Object.entries(connectors).map(([k, c]) => [k, c.state])), web: { status: 'conectado', detail: `${PUBLICA || `http://localhost:${PORT}`}/consulta` }, url: PUBLICA || null });
  if (is('POST', 'users') || is('PATCH', 'users', ':id')) {
    if (!user.admin || DEMO) throw new AppError(DEMO ? 'En la demo no se crean usuarios' : 'Solo un administrador puede hacer eso', 403);
    const b = await body();
    if (m === 'POST') { await newUser(b, false); return send(res, 200, { ok: true }); }
    if ('password' in b) {
      const u = db.get('SELECT * FROM users WHERE id=?', id); if (!u) throw new AppError('No existe', 404);
      await cambiarClave(u, b.password, id === user.id ? sha(cookie(req)) : ''); return send(res, 200, { ok: true });
    }
    if (id === user.id) throw new AppError('No podés desactivarte a vos mismo');
    db.run('UPDATE users SET active=? WHERE id=?', b.active ? 1 : 0, id); if (!b.active) db.run('DELETE FROM sessions WHERE user_id=?', id);
    return send(res, 200, { ok: true });
  }
  if (is('GET', 'files', ':id')) {
    const f = db.get('SELECT * FROM attachments WHERE id=?', id), file = f && path.join(filesDir, f.file);
    if (!f || !fs.existsSync(file)) throw new AppError('No existe ese archivo', 404);
    const img = /^image\/(png|jpeg|webp|gif)$/.test(f.mime);
    res.writeHead(200, { ...SEC, 'Content-Type': img ? f.mime : 'application/octet-stream', 'Content-Length': f.size, 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': `${img ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}` });
    return fs.createReadStream(file).pipe(res);
  }
  if (DEMO && is('POST', 'demo')) return send(res, 200, simulate(core));
  throw new AppError('No existe', 404);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const hook = /^\/webhook\/(instagram|whatsapp)$/.exec(url.pathname)?.[1];
    if (hook) {
      if (req.method === 'GET') { const c = meta.verify(url.searchParams); res.writeHead(c ? 200 : 403, { 'Content-Type': 'text/plain', ...SEC }); return res.end(c ?? ''); }
      if (req.method !== 'POST') throw new AppError('No existe', 404);
      const ok = meta.accept(hook, await rawBody(req, 3e6), req.headers['x-hub-signature-256']);
      res.writeHead(ok ? 200 : 403, SEC); return res.end();
    }
    if (url.pathname === '/salud') { db.get('SELECT 1'); return send(res, 200, { ok: true }); }
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET') throw new AppError('No existe', 404);
    const name = url.pathname === '/' ? 'index.html' : url.pathname === '/consulta' ? 'consulta.html' : url.pathname.slice(1);
    const file = path.join(DIR, 'public', path.basename(name));
    if (name.includes('/') || !fs.existsSync(file) || !MIME[path.extname(file)]) throw new AppError('No existe', 404);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Cache-Control': 'no-cache', ...SEC }); fs.createReadStream(file).pipe(res);
  } catch (e) {
    if (!(e instanceof AppError)) console.error(e);
    if (!res.headersSent) send(res, e instanceof AppError ? e.code : 500, { error: e instanceof AppError ? e.message : 'Algo falló en el servidor', ...(e.extra ?? {}) }); else res.end();
  }
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `El CRM ya está abierto en http://localhost:${PORT}` : e); process.exit(1); });
server.listen(PORT, env.HOST || '127.0.0.1', () => {
  const u = `${PUBLICA || `http://localhost:${PORT}`}/`;
  console.log(`\nKlab CRM${DEMO ? ' (DEMO con datos inventados)' : ''}: ${u}`);
  if (setupCode) console.log(`\nPrimera vez: creá tu usuario entrando a\n${u}#alta=${setupCode}\n`);
});
// Al reiniciar o publicar una versión nueva, cierra bien la base.
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { mail.stop(); for (const r of clients) r.end(); server.close(); setTimeout(() => { db.close?.(); process.exit(0); }, 500); });
