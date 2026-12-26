const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7.5 8 6 8-6"/>', instagram: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><path d="M16.6 7.4h.01"/>',
  whatsapp: '<path d="M4 20l1.2-4A8 8 0 1 1 8.300 19z"/><path d="M9 9c0 3 3 6 6 6l1-1.700-2-1-1 .8a5 5 0 0 1-2-2l.8-1-1-2z"/>',
  web: '<rect x="5" y="3.500" width="14" height="17" rx="3"/><path d="M8.500 8.500h7M8.500 12h7M8.500 15.500h4"/>',
  inbox: '<path d="M4 13 6.500 5h11L20 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 13h4.500l1.500 2.500h4l1.500-2.500H20"/>', user: '<circle cx="12" cy="8" r="3.700"/><path d="M5 20c.6-4 3.500-6 7-6s6.400 2 7 6"/>', none: '<circle cx="12" cy="12" r="8" stroke-dasharray="3 3.300"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>', check: '<circle cx="12" cy="12" r="8"/><path d="m8.700 12.200 2.300 2.300 4.3-4.700"/>', bot: '<path d="M4 7h16M4 12h10M4 17h7"/>',
  people: '<circle cx="9" cy="8.500" r="3.200"/><path d="M3 19c.5-3.400 3-5 6-5s5.500 1.600 6 5M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17.500 14.300c2 .7 3.200 2.300 3.500 4.700"/>', plug: '<path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4"/>',
  team: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="10" r="2.500"/><path d="M8 17c.5-2 2-3 4-3s3.500 1 4 3"/>', search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.500-4.500"/>', back: '<path d="m14 6-6 6 6 6"/>', out: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9"/>', cut: '<path d="M9 15 7 17a3.500 3.500 0 0 1-5-5l2.500-2.500M15 9l2-2a3.500 3.500 0 0 1 5 5l-2.500 2.500M8 4v2M4 8h2M16 20v-2M20 16h-2"/>', sale: '<path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8z"/><path d="M8.500 8.500h.01"/>', help: '<circle cx="12" cy="12" r="8"/><path d="M9.800 9.700a2.300 2.300 0 1 1 3.200 2.100c-.7.4-1 .8-1 1.500M12 16h.01"/>', trash: '<path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7"/>', board: '<rect x="4" y="4" width="4.500" height="16" rx="1.500"/><rect x="10" y="4" width="4.500" height="10" rx="1.500"/><rect x="16" y="4" width="4.500" height="13" rx="1.500"/>', clip: '<path d="m19 11.500-7.300 7.300a4.500 4.500 0 0 1-6.400-6.400l7.800-7.800a3 3 0 0 1 4.300 4.300l-7.600 7.500a1.500 1.500 0 0 1-2.200-2.100l6.700-6.700"/>', x: '<path d="m7 7 10 10M17 7 7 17"/>', sheet: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M4 15h16M10 4v16"/>',
};
const ic = (k, s) => svg(I[k], s), CH = { mail: 'Mail', instagram: 'Instagram', whatsapp: 'WhatsApp', web: 'Formulario' };
const ST = { nuevo: 'Nuevo', abierto: 'Abierto', pendiente: 'Pendiente', resuelto: 'Resuelto', cerrado: 'Cerrado' }, PR = { baja: 'Baja', normal: 'Normal', alta: 'Alta', urgente: 'Urgente' };
const AR = { sin: 'Sin clasificar', ventas: 'Ventas', soporte: 'Soporte' };
const VIEWS = { activos: ['Bandeja', 'inbox'], ventas: ['Ventas', 'sale'], soporte: ['Soporte', 'help'], sinclas: ['Sin clasificar', 'none'], mios: ['Asignados a mí', 'user'], pendientes: ['En espera', 'clock'], cerrados: ['Cerrados', 'check'], auto: ['Boletines', 'bot'], papelera: ['Eliminados', 'trash'] };
const S = { me: null, demo: false, view: 'activos', channel: '', q: '', users: [], counts: {}, tickets: [], open: null, all: false, note: false, drafts: {}, files: {}, tags: [], tagging: false, bf: { q: '', tag: '', who: '', area: '' }, just: false };

async function api(method, path, body) {
  if (window.KLAB_DEMO) return window.KLAB_DEMO.api(method, path, body);
  const r = await fetch('/api/' + path, { method, headers: { 'X-Klab': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: 'El CRM no respondió' }));
  if (r.status === 401 && S.me) { S.me = null; location.reload(); }
  if (!r.ok) throw Object.assign(new Error(j.error), j);
  return j;
}
let tt; const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = 'on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = '', bad ? 6000 : 2800); };
const safe = fn => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message || 'No se pudo conectar con el CRM', true); } };
const fmtD = d => d ? d.replace(/\B(?=(\d{3})+$)/g, '.') : '';
const fmtC = c => c ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c[10]}` : '';
const hm = t => new Date(t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
const dayName = t => { const d = new Date(t), n = new Date(), k = Math.round((new Date(n).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5); return k === 0 ? 'Hoy' : k === 1 ? 'Ayer' : d.toLocaleDateString('es-AR', { weekday: k < 7 ? 'long' : undefined, day: 'numeric', month: 'long', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }).replace(/^./, c => c.toUpperCase()); };
const ago = t => { const m = (Date.now() - t) / 6e4; return m < 1 ? 'ahora' : m < 60 ? `${m | 0} min` : m < 1440 ? `${m / 60 | 0} h` : m < 10080 ? `${m / 1440 | 0} d` : new Date(t).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' }); };
const ini = n => esc(String(n ?? '?').split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase());
const opts = (o, v) => Object.entries(o).map(([k, n]) => `<option value="${k}"${k === String(v) ? ' selected' : ''}>${esc(n)}</option>`).join('');
// Cada etiqueta tiene siempre el mismo color.
const hue = s => { let h = 7; for (const c of s.toLowerCase()) h = (h * 33 + c.codePointAt(0)) >>> 0; return [172, 14, 42, 265, 205, 330, 100, 232][h % 8]; };
const tag = (t, quita) => `<span class="tag" style="--h:${hue(t)}">${esc(t)}${quita ? `<button type="button" data-a="untag" data-t="${esc(t)}" aria-label="Quitar etiqueta ${esc(t)}">${ic('x', 13)}</button>` : ''}</span>`;
const fileUrl = f => window.KLAB_DEMO ? window.KLAB_DEMO.archivo(f.id) : `/api/files/${f.id}`;
const isDesk = () => matchMedia('(min-width:821px)').matches;

// ---------- Marco ----------
function shell(section) {
  const link = (h, k, n, on, c, cls = '') => `<a href="${h}" class="${on ? 'on' : ''} ${cls}"${on ? ' aria-current="page"' : ''}>${ic(k)}${n}${c ? `<b>${c}</b>` : ''}</a>`;
  if (!$('.shell')) app.innerHTML = `<div class="shell">${S.demo ? '<div class="demo"><span>Demo con datos inventados<i>. No se envía nada a nadie.</i></span><button data-a="sim">Simular un mensaje</button></div>' : ''}<aside class="side"></aside><main class="main"></main></div>`;
  $('.side').innerHTML = `<div class="logo"><img src="logo-white.png" alt="Klab Soft"></div>
  <nav class="nav views" aria-label="Tickets">${Object.entries(VIEWS).map(([k, [n, i]]) => link(`#/v/${k}`, i, n, section === 'tickets' && S.view === k, S.counts[k])).join('')}</nav>
  <nav class="nav" aria-label="Secciones">${link('#/v/activos', 'inbox', 'Tickets', section === 'tickets', 0, 'inbox')}${link('#/estados', 'board', 'Estados', section === 'estados')}${link('#/clientes', 'people', 'Clientes', section === 'clientes')}${link('#/automatico', 'bot', 'Respuestas', section === 'automatico', 0, 'hide-s')}${link('#/canales', 'plug', 'Canales', section === 'canales')}${link('#/equipo', 'team', 'Equipo', section === 'equipo')}</nav>
  <div class="me"><span class="av">${ini(S.me.name)}</span>${esc(S.me.name)}${S.demo ? '' : `<button data-a="logout" aria-label="Cerrar sesión" title="Cerrar sesión">${ic('out')}</button>`}</div>`;
  S.section = section;
  return $('.main');
}

// ---------- Tickets ----------
async function loadList() {
  const mine = ++loadList.n, r = await api('GET', `tickets?${new URLSearchParams({ view: S.view, channel: S.channel, q: S.q })}`);
  if (mine !== loadList.n) return;
  S.tickets = r.tickets; S.counts = r.counts;
}
loadList.n = 0;
function drawList() {
  const el = $('.rows'); if (!el) return;
  el.innerHTML = S.tickets.map(t => `<a class="row ${t.channel} ${t.unread ? 'un' : ''} ${t.id === S.open?.ticket.id ? 'on' : ''}" href="#/t/${t.id}">
    <span class="ci" title="${CH[t.channel]}">${ic(t.channel, 16)}</span><span class="who">${esc(t.customer)}${t.company ? `, ${esc(t.company)}` : ''}</span><time>${ago(t.updated)}</time>
    <span class="sub">${esc(t.subject)}</span>${t.preview && t.preview !== t.subject ? `<span class="pre">${esc(t.preview)}</span>` : ''}${t.tags.length ? `<span class="tgs">${t.tags.map(x => tag(x)).join('')}</span>` : ''}
    <span class="tags"><span class="st s-${t.status}">${ST[t.status]}</span>${/alta|urgente/.test(t.priority) ? `<span class="pr-${t.priority}">${PR[t.priority]}</span>` : ''}${t.assignee ? `<span>${esc(t.assignee)}</span>` : ''}${t.area === 'sin' ? '' : `<span>${AR[t.area]}</span>`}${t.cuit || t.dni ? `<span class="cu">${t.cuit ? fmtC(t.cuit) : 'DNI ' + fmtD(t.dni)}</span>` : ''}</span></a>`).join('')
    || `<div class="empty"><h3>${S.q ? 'Sin resultados' : 'No hay tickets acá'}</h3><p>${S.q ? 'Probá con otro nombre, CUIT, DNI o palabra del mensaje.' : 'Cuando llegue un mensaje, aparece solo.'}</p></div>`;
}
async function ticketsPage(id) {
  if (!S.users.length) S.users = await api('GET', 'users');
  S.tags = await api('GET', 'tags');
  await loadList();
  const main = shell('tickets');
  if (!$('.desk')) {
    main.innerHTML = `<div class="desk"><section class="list" aria-label="Lista de tickets"><header><h1></h1><select class="mview" aria-label="Vista"></select>
      <div class="search">${ic('search', 16)}<input type="search" id="q" aria-label="Buscar tickets" placeholder="Nombre, CUIT, DNI o mensaje"></div>
      <div class="chs" role="group" aria-label="Canal"><button data-ch="">Todos</button>${Object.entries(CH).map(([k, n]) => `<button data-ch="${k}" class="${k}" aria-label="${n}" title="${n}">${ic(k, 17)}</button>`).join('')}</div></header><div class="rows"></div></section>
      <section class="thread" aria-label="Conversación"></section><aside class="panel" aria-label="Cliente"></aside></div>`;
    $('#q').value = S.q;
  }
  $('.list h1').textContent = VIEWS[S.view][0]; $('.mview').innerHTML = opts(Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, v[0]])), S.view);
  document.querySelectorAll('[data-ch]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ch === S.channel));
  if (!id && isDesk() && S.tickets[0]) return location.replace(`#/t/${S.tickets[0].id}`);
  $('.desk').classList.toggle('open', !!id); $('.desk').classList.remove('info');
  if (!id) { S.open = null; drawList(); $('.thread').innerHTML = '<div class="empty"><h2>Todo al día</h2><p>No hay tickets en esta vista.</p></div>'; $('.panel').innerHTML = ''; return; }
  if (S.open?.ticket.id !== id) { S.note = false; S.all = false; S.tagging = false; }
  await openTicket(id);
}
async function openTicket(id) {
  S.open = await api('GET', `tickets/${id}`);
  if (S.all === true) S.line = await api('GET', `customers/${S.open.customer.id}/timeline`);
  if (S.open.ticket.unread) { api('PATCH', `tickets/${id}`, { read: true }).catch(() => {}); const r = S.tickets.find(t => t.id === id); if (r) r.unread = 0; }
  drawList(); drawThread(); drawPanel($('.panel'), S.open.customer);
}
const cuits = s => esc(s).replace(/(?<!\d)(\d{2}[-.\s]?\d{8}[-.\s]?\d)(?!\d)/g, '<mark>$1</mark>');
function flow({ messages, events }, ctx, showChannel) {
  let day = '';
  return [...messages.map(m => ({ ...m, m: 1 })), ...events].sort((a, b) => a.created - b.created || (a.m ? 0 : 1) - (b.m ? 0 : 1)).map(x => {
    const d = dayName(x.created), sep = d !== day ? `<div class="day">${day = d}</div>` : '';
    if (!x.m) return `${sep}<div class="ev">${esc(x.text)}${x.user ? `, por ${esc(x.user)}` : ''} <time>${hm(x.created)}</time></div>`;
    const ch = x.channel ?? ctx.channel, inn = x.kind === 'in';
    const who = inn ? ctx.name : x.auto ? 'Respuesta automática' : x.user ?? 'Klab, desde fuera del CRM';
    return `${sep}<article class="item ${x.kind} ${x.status} ${ch}">${inn ? `<span class="ci">${ic(ch, 16)}</span>` : `<span class="av">${x.auto ? ic('bot', 15) : ini(x.user ?? 'K')}</span>`}
      <div class="meta"><b>${esc(who)}</b>${x.kind === 'nota' ? '<span>nota interna</span>' : showChannel ? `<span>por ${CH[ch]}</span>` : ''}<time>${hm(x.created)}</time>${showChannel ? `<a href="#/t/${x.ticket_id}">ticket ${x.ticket_id}</a>` : ''}${x.status === 'enviando' ? '<span>enviando…</span>' : ''}${x.status === 'error' ? `<span class="err">No salió: ${esc(x.error)}</span>` : ''}</div>
      ${x.body || !x.files.length ? `<div class="bub">${cuits(x.body)}</div>` : ''}${x.files.length ? `<div class="files">${x.files.map(f => `<a href="${fileUrl(f)}" target="_blank" rel="noopener">${/^image\/(png|jpeg|webp|gif)$/.test(f.mime) ? `<img src="${fileUrl(f)}" alt="${esc(f.name)}" loading="lazy">` : esc(f.name)}</a>`).join('')}</div>` : ''}</article>`;
  }).join('');
}
function drawThread() {
  const { ticket: t, customer: c, messages, events } = S.open, el = $('.thread');
  if (el.dataset.id !== String(t.id)) {
    el.dataset.id = t.id;
    el.innerHTML = `<header></header><div class="flow" tabindex="0" aria-label="Mensajes"></div><p class="warn" hidden></p><form class="comp"><div class="tabs"><button type="button" data-a="reply"></button><button type="button" data-a="note">Nota interna</button></div><textarea id="body" aria-label="Mensaje"></textarea><div class="adj"></div><footer><button type="button" class="ib" data-a="clip" aria-label="Adjuntar imagen o PDF" title="Adjuntar imagen o PDF">${ic('clip', 19)}</button><input type="file" id="fl" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" multiple hidden><span>Ctrl + Enter para enviar</span><select id="next" aria-label="Estado al enviar"></select><button class="btn main small">Enviar</button></footer></form>`;
    $('#body').value = S.drafts[t.id] ?? '';
  }
  const f = $('.flow', el), stick = f.scrollHeight - f.scrollTop - f.clientHeight < 80 || f.dataset.k !== `${t.id}${S.all}`;
  const escribe = $('#nt') && document.activeElement === $('#nt'), nt = $('#nt')?.value ?? '';
  $('header', el).innerHTML = `<div class="top"><a class="back" href="#/v/${S.view}" aria-label="Volver a la lista">${ic('back', 22)}</a><h2><span class="num">#${t.id}</span>${esc(t.subject)}</h2><div class="acts">${t.deleted ? `<button class="btn ghost small" data-a="restore">Restaurar</button>${S.me.admin ? '<button class="btn ghost small" data-a="purge">Borrar para siempre</button>' : ''}` : `<button class="btn ghost small" data-a="${/resuelto|cerrado/.test(t.status) ? 'reopen' : 'shut'}">${/resuelto|cerrado/.test(t.status) ? 'Reabrir' : 'Cerrar caso'}</button><button class="ib" data-a="del" aria-label="Eliminar caso" title="Eliminar caso">${ic('trash')}</button>`}</div></div><div class="sure"></div>
    <div class="ctl"><select data-p="area" aria-label="Tipo de consulta">${opts(AR, t.area)}</select><select data-p="status" aria-label="Estado">${opts(ST, t.status)}</select><select data-p="priority" aria-label="Prioridad">${opts(Object.fromEntries(Object.entries(PR).map(([k, v]) => [k, 'Prioridad ' + v.toLowerCase()])), t.priority)}</select><select data-p="assignee_id" aria-label="Responsable"><option value="">Sin asignar</option>${opts(Object.fromEntries(S.users.filter(u => u.active || u.id === t.assignee_id).map(u => [u.id, u.name])), t.assignee_id)}</select>
    <button class="btn ghost small pan" data-a="info">Cliente</button><div class="seg" role="group" aria-label="Historial"><button data-a="one" aria-pressed="${!S.all}">Este ticket</button><button data-a="all" aria-pressed="${S.all === true}">Todo el cliente</button><button data-a="mails" aria-pressed="${S.all === 'mails'}">Mails</button></div></div>
    <div class="tgs">${t.tags.map(x => tag(x, true)).join('')}${S.tagging ? '' : `<button class="link" data-a="tagging">${t.tags.length ? 'Agregar etiqueta' : 'Agregar etiqueta: de qué se trata'}</button>`}</div>${S.tagging ? `<form class="tagf" data-f="tag"><input id="nt" name="tag" maxlength="30" autocomplete="off" aria-label="Etiqueta nueva" placeholder="Elegí una o escribí otra"><button class="btn ghost small">Agregar</button><button type="button" class="link" data-a="tagging">Listo</button><div class="tgs">${S.tags.filter(x => !t.tags.includes(x)).map(x => `<button type="button" class="tag" style="--h:${hue(x)}" data-a="addtag" data-t="${esc(x)}">${esc(x)}</button>`).join('')}</div></form>` : ''}`;
  if ($('#nt')) { $('#nt').value = nt; if (escribe) $('#nt').focus(); }
  if (S.all === 'mails') { if (f.dataset.k !== `${t.id}mails`) { f.dataset.k = `${t.id}mails`; loadMails(f, c); } return drawComp(); }
  f.innerHTML = flow(S.all ? S.line : { messages, events }, { name: c.name, channel: t.channel }, S.all); f.dataset.k = `${t.id}${S.all}`;
  if (stick) f.scrollTop = f.scrollHeight;
  drawComp();
}
// Mails con este cliente, traídos de Gmail en el momento. El texto se baja al abrir cada uno.
async function loadMails(f, c) {
  const k = f.dataset.k, sigue = () => f.isConnected && f.dataset.k === k;
  f.innerHTML = '<div class="empty"><p>Buscando mails en comercial@…</p></div>'; f.scrollTop = 0;
  try {
    const r = await api('GET', `customers/${c.id}/mails`); if (!sigue()) return;
    f.innerHTML = r.mails.length ? `<p class="quiet">Los últimos mails con ${esc(r.direcciones.join(' y '))}. Tocá uno para leerlo.</p>${r.mails.map(m => `<details class="ml" data-c="${c.id}" data-uid="${m.uid}"><summary><b>${esc(m.subject)}</b><span>${m.nuestro ? 'Enviado por Klab' : `De ${esc(m.de)}`}</span><time>${new Date(m.at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}, ${hm(m.at)}</time></summary><div class="bub">Abriendo…</div></details>`).join('')}`
      : `<div class="empty"><h3>No hay mails con este cliente</h3><p>${r.direcciones.length ? `No encontramos mails con ${esc(r.direcciones.join(' ni '))}.` : 'No dejó un mail en sus casos.'}</p></div>`;
  } catch (e) { if (sigue()) f.innerHTML = `<div class="empty"><h3>No se pudieron traer los mails</h3><p>${esc(e.message)}</p><button class="btn ghost small" data-a="mails">Probar de nuevo</button></div>`; }
}
document.addEventListener('toggle', async e => {
  const d = e.target; if (!d.matches?.('.ml') || !d.open || d.dataset.ok) return;
  d.dataset.ok = 1;
  try { const m = await api('GET', `customers/${d.dataset.c}/mails/${d.dataset.uid}`); $('.bub', d).innerHTML = cuits(m.body); if (m.files.length) d.insertAdjacentHTML('beforeend', `<p class="quiet">Adjuntos, para abrir desde Gmail: ${esc(m.files.join(', '))}</p>`); }
  catch (x) { delete d.dataset.ok; $('.bub', d).textContent = x.message; }
}, true);
function drawComp() {
  const t = S.open.ticket, comp = $('.comp'), why = t.deleted ? 'El caso está en Eliminados. Restauralo para seguir.' : t.status === 'cerrado' ? 'El ticket está cerrado. Reabrilo para volver a responder.' : t.channel === 'web' && !t.connected ? (t.email ? 'El CRM todavía no puede enviar solo. Escribí tu respuesta y elegí por dónde mandarla: se abre con el texto listo.' : 'No dejó mail. Escribí tu respuesta y mandala por WhatsApp: se abre con el texto listo.') : !t.connected ? `${CH[t.channel]} todavía no está conectado. Podés dejar una nota interna.` : !t.can_reply ? `Pasaron más de 24 horas desde el último mensaje y ${CH[t.channel]} no permite responder. Escribile por otro canal.` : '';
  comp.classList.toggle('note', S.note); drawFiles();
  $('[data-a=clip]', comp).hidden = !S.note && !/mail|web/.test(t.channel);
  $('[data-a=reply]', comp).textContent = `Responder por ${CH[t.channel === 'web' ? 'mail' : t.channel]}`; $('[data-a=reply]', comp).setAttribute('aria-pressed', !S.note); $('[data-a=note]', comp).setAttribute('aria-pressed', S.note);
  $('#body').placeholder = S.note ? 'Solo la ve el equipo' : `Escribile a ${S.open.customer.name}`;
  $('#next').hidden = S.note; if (!$('#next').options.length) $('#next').innerHTML = opts({ '': 'Mantener estado', pendiente: 'Dejar pendiente', resuelto: 'Marcar resuelto', cerrado: 'Cerrar caso' }, '');
  $('.btn.main', comp).textContent = S.note ? 'Guardar nota' : 'Enviar'; $('.btn.main', comp).disabled = !S.note && !!why;
  const w = $('.warn'); w.hidden = S.note || !why; w.textContent = why;
  if (t.channel === 'web' && why && !t.deleted && t.status !== 'cerrado') w.insertAdjacentHTML('beforeend', `<span class="out">${t.phone ? '<button type="button" class="btn ghost small" data-a="porWa">Mandar por WhatsApp</button>' : ''}${t.email ? '<button type="button" class="btn ghost small" data-a="porMail">Mandar por Gmail</button>' : ''}</span>`);
}

// ---------- Adjuntos ----------
const mb = n => n < 1e6 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
function drawFiles() {
  const l = S.files[S.open.ticket.id] ?? [];
  $('.adj').innerHTML = l.map((f, i) => `<span class="fl">${f.mime === 'application/pdf' ? '<b>PDF</b>' : `<img src="${f.url}" alt="">`}<span title="${esc(f.name)}">${esc(f.name)}</span><small>${mb(f.size)}</small><button type="button" data-a="unfile" data-i="${i}" aria-label="Quitar ${esc(f.name)}">${ic('x', 15)}</button></span>`).join('');
}
async function addFiles(list) {
  const t = S.open?.ticket, all = [...list]; if (!t || !all.length || !$('.comp')) return;
  if (!S.note && !/mail|web/.test(t.channel)) throw new Error('Los adjuntos salen solo por mail');
  for (const f of all) if (!/^(image\/(png|jpeg|webp|gif)|application\/pdf)$/.test(f.type)) throw new Error(`“${f.name}” no es una imagen ni un PDF`);
  const l = S.files[t.id] ??= [];
  if (l.length + all.length > 10) throw new Error('Se pueden adjuntar hasta 10 archivos por mensaje');
  if ([...l, ...all].reduce((n, f) => n + f.size, 0) > 15 * 1048576) throw new Error('Los adjuntos pasan los 15 MB en total. Mandalos en dos mensajes.');
  l.push(...await Promise.all(all.map(f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok({ name: f.name, mime: f.type, size: f.size, url: r.result }); r.onerror = () => no(new Error(`No se pudo leer “${f.name}”`)); r.readAsDataURL(f); }))));
  if (S.open?.ticket.id === t.id && $('.adj')) drawFiles();
}

// ---------- Tablero por estado ----------
const COL = { nuevo: 'Todavía sin responder', abierto: 'Lo estamos trabajando', pendiente: 'Esperamos algo del cliente', resuelto: 'Hecho, por si vuelve a escribir', cerrado: 'Terminado' };
async function estadosPage() {
  [S.users, S.tags, S.board] = await Promise.all([api('GET', 'users'), api('GET', 'tags'), api('GET', 'tickets?view=tablero')]);
  S.counts = S.board.counts;
  const main = shell('estados');
  if (!$('.board')) main.innerHTML = `<div class="kan"><header><div><h1>Estados</h1><p class="quiet">Mové cada caso de columna según cómo viene. Al cliente no le llega nada.</p></div><div class="fil"></div></header><div class="board"></div></div>`;
  drawBoard();
}
const filtra = t => { const f = S.bf, q = f.q.trim().toLowerCase(); return (!f.tag || t.tags.includes(f.tag)) && (!f.area || t.area === f.area) && (!f.who || (f.who === '0' ? !t.assignee_id : t.assignee_id === +f.who)) && (!q || `#${t.id} ${t.customer} ${t.company} ${t.subject} ${t.tags.join(' ')}`.toLowerCase().includes(q)); };
function drawBoard() {
  const f = S.bf, all = S.board.tickets, l = all.filter(filtra), fil = $('.fil'), sel = (k, n, o) => `<select data-bf="${k}" aria-label="${n}"><option value="">${n}</option>${opts(o, f[k])}</select>`;
  if (!fil.contains(document.activeElement)) fil.innerHTML = `<div class="search">${ic('search', 16)}<input type="search" id="bq" value="${esc(f.q)}" aria-label="Buscar en el tablero" placeholder="Buscar"></div>${sel('tag', 'Etiquetas', Object.fromEntries([...new Set(all.flatMap(t => t.tags))].sort().map(x => [x, x])))}${sel('area', 'Tipo', AR)}${sel('who', 'Equipo', { ...Object.fromEntries(S.users.filter(u => u.active).map(u => [u.id, u.name])), '0': 'Sin asignar' })}`;
  const pos = [...document.querySelectorAll('.col .cards')].map(x => x.scrollTop);
  $('.board').innerHTML = Object.keys(ST).map(s => { const c = l.filter(t => t.status === s); return `<section class="col" data-s="${s}" aria-label="${ST[s]}"><h2><span class="st s-${s}">${ST[s]}</span><b>${c.length}</b></h2><p class="quiet">${COL[s]}</p><div class="cards">${c.map(card).join('') || '<p class="nada">Nada por acá</p>'}</div>${/resuelto|cerrado/.test(s) ? '<p class="quiet pie">De los últimos 30 días</p>' : ''}</section>`; }).join('');
  document.querySelectorAll('.col .cards').forEach((x, i) => { x.scrollTop = pos[i] ?? 0; });
}
const card = t => `<article class="card ${t.channel}" draggable="true" data-id="${t.id}"><a href="#/t/${t.id}" draggable="false"><b>${esc(t.subject)}</b></a><span class="quiet">${esc(t.customer)}${t.company ? `, ${esc(t.company)}` : ''}</span>${t.tags.length ? `<div class="tgs">${t.tags.map(x => tag(x)).join('')}</div>` : ''}
  <footer><span class="cc" title="${CH[t.channel]}">${ic(t.channel, 15)}</span><span>#${t.id}</span>${/alta|urgente/.test(t.priority) ? `<span class="pr-${t.priority}">${PR[t.priority]}</span>` : ''}<time>${ago(t.updated)}</time>${t.assignee ? `<span class="av" title="${esc(t.assignee)}">${ini(t.assignee)}</span>` : ''}</footer>
  <select class="mv" data-mv="${t.id}" aria-label="Mover ${esc(t.subject)} a otro estado">${opts(ST, t.status)}</select></article>`;
async function mover(id, status) {
  const t = S.board.tickets.find(x => x.id === id); if (!t || t.status === status) return;
  const antes = t.status; t.status = status; drawBoard();
  try { await api('PATCH', `tickets/${id}`, { status }); toast(`Caso #${id} en ${ST[status]}`); } catch (e) { t.status = antes; if ($('.board')) drawBoard(); throw e; }
}
let drag = null;
const colDe = e => drag && e.target.closest?.('.col');
addEventListener('dragstart', e => { const c = e.target.closest?.('.card'); if (!c) return; drag = +c.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', `#${drag}`); setTimeout(() => c.classList.add('drag')); });
addEventListener('dragend', () => { drag = null; document.querySelectorAll('.drag,.over').forEach(x => x.classList.remove('drag', 'over')); if (S.late) { S.late = false; live(); } });
addEventListener('dragover', e => {
  const c = colDe(e); document.querySelectorAll('.col.over').forEach(x => x !== c && x.classList.remove('over'));
  if (c) { e.preventDefault(); c.classList.add('over'); }
  else if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); if (!e.target.closest?.('.thread')) e.dataTransfer.dropEffect = 'none'; }
});
addEventListener('drop', e => {
  const c = colDe(e); if (c) { e.preventDefault(); return safe(mover)(drag, c.dataset.s); }
  if (e.dataTransfer?.files.length) { e.preventDefault(); if (e.target.closest?.('.thread')) safe(addFiles)(e.dataTransfer.files); }
});
addEventListener('paste', e => { if (e.target.id === 'body' && e.clipboardData.files.length) { e.preventDefault(); safe(addFiles)(e.clipboardData.files); } });

// ---------- Ficha del cliente ----------
function drawPanel(el, c) {
  if (el.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName) && el.dataset.c === String(c.id)) return;
  el.dataset.c = c.id; S.cust = c;
  const many = c.identities.length > 1;
  el.innerHTML = `<div class="hd"><div><h2>${esc(c.name)}</h2>${c.company ? `<span class="quiet">${esc(c.company)}</span>` : ''}</div><button class="link" data-a="edit">Editar</button></div>
  <div class="node ${c.cuit || c.dni ? 'linked' : ''} ${S.just ? 'just' : ''}"><div class="plate ${c.cuit || c.dni ? '' : 'none'}">${c.cuit ? `<small>CUIT</small><strong>${c.cuit_fmt}</strong>` : ''}${c.dni ? (c.cuit ? `<small>DNI ${c.dni_fmt}</small>` : `<small>DNI</small><strong>${c.dni_fmt}</strong>`) : ''}${c.cuit || c.dni ? '' : `<small>Cargá su CUIT o DNI para juntar sus canales</small><form data-f="doc"><input name="doc" inputmode="numeric" autocomplete="off" aria-label="CUIT o DNI" placeholder="CUIT o DNI"><button class="btn ghost small">Guardar</button></form>`}</div>
  ${c.identities.map(i => `<div class="br ${i.channel}"><span class="ci">${ic(i.channel, 16)}</span><span class="t"><span title="${esc(i.handle)}">${esc(i.handle)}</span><small>${CH[i.channel]}</small></span>${many ? `<button data-a="unlink" data-id="${i.id}" aria-label="Separar ${esc(i.handle)} de esta ficha" title="Separar de esta ficha">${ic('cut', 16)}</button>` : ''}</div>`).join('')}</div>
  <div class="slot">${c.hits.map(h => `<div class="hint"><p>${h.other_id ? `Pasó el <mark>${h.cuit_fmt}</mark>, que ya es de <b>${esc(h.other_name)}</b>. ¿Es el mismo cliente?` : `Mencionó el <mark>${h.cuit_fmt}</mark>. ¿Es el suyo?`}</p><div><button class="btn main small" data-a="accept" data-c="${h.cuit}">${h.other_id ? 'Vincular' : 'Guardar'}</button><button class="btn ghost small" data-a="dismiss" data-id="${h.identity_id}" data-c="${h.cuit}">No es</button></div></div>`).join('')}</div>
  ${c.email || c.phone ? `<h3>Contacto</h3>${c.email ? `<p class="note">${esc(c.email)}</p>` : ''}${c.phone ? `<p class="note">+${esc(c.phone)}</p>` : ''}` : ''}
  ${c.notes ? `<h3>Notas del cliente</h3><p class="note">${esc(c.notes)}</p>` : ''}
  <h3>Historial de tickets</h3>${c.tickets.map(t => `<a class="tk ${t.channel} ${S.section === 'tickets' && t.id === S.open?.ticket.id ? 'on' : ''}" href="#/t/${t.id}">${ic(t.channel, 17)}<span>${esc(t.subject)}</span><small><span class="st s-${t.status}">${ST[t.status]}</span><span>#${t.id}</span><span>${ago(t.updated)}</span></small></a>`).join('')}
  ${c.events.length && S.section === 'tickets' ? `<h3>Cambios en la ficha</h3>${c.events.slice(0, 8).map(e => `<p class="quiet" style="font-size:13px;margin:.3rem 0">${esc(e.text)}${e.user ? `, por ${esc(e.user)}` : ''}</p>`).join('')}` : ''}
  <button class="btn ghost small pan" data-a="info" style="margin-top:1.4rem">Cerrar ficha</button>`;
  S.just = false;
}
async function saveDoc(doc, confirm) {
  const before = S.cust.identities.length;
  try {
    const r = await api('POST', `customers/${S.cust.id}/doc`, { doc, confirm });
    document.activeElement?.blur(); S.just = true;
    if (S.section === 'clientes') { if (r.customerId !== S.cust.id) location.hash = `#/clientes/${r.customerId}`; else await route(); } else { await loadList(); await openTicket(S.open.ticket.id); }
    toast(S.cust.identities.length > before ? 'Canales vinculados en una sola ficha' : 'Documento guardado');
  } catch (e) {
    if (!e.conflict) throw e;
    $('.slot').innerHTML = `<div class="hint"><p>Ese documento ya es de <b>${esc(e.conflict.name)}</b>${e.conflict.company ? ` (${esc(e.conflict.company)})` : ''}, que escribe por ${e.conflict.channels.map(c => `${CH[c.channel]}: ${esc(c.handle)}`).join(' y ')}. ¿Es el mismo cliente?</p><div><button class="btn main small" data-a="accept" data-c="${esc(doc)}">Vincular</button><button class="btn ghost small" data-a="cancel">Cancelar</button></div></div>`;
  }
}

// ---------- Otras pantallas ----------
async function clientesPage(id) {
  if (id) {
    const [c, line] = await Promise.all([api('GET', `customers/${id}`), api('GET', `customers/${id}/timeline`)]);
    shell('clientes').innerHTML = `<div class="cust"><aside class="panel"></aside><section class="thread"><header><h2>Todo lo que hablamos</h2></header><div class="flow" tabindex="0" aria-label="Historial">${flow(line, { name: c.name }, true)}</div></section></div>`;
    drawPanel($('.panel'), c); if (isDesk()) $('.flow').scrollTop = 1e9; return;
  }
  const main = shell('clientes');
  main.innerHTML = `<div class="page"><h1>Clientes</h1><p>Cada ficha junta los canales de una misma persona o empresa por su CUIT o DNI. El Excel trae una fila por caso, con los datos del cliente y su consulta.</p><button class="btn ghost small" data-a="excel" style="margin:0 0 1.1rem">${ic('sheet', 16)}Descargar Excel de seguimiento</button><div class="search">${ic('search', 16)}<input type="search" id="cq" aria-label="Buscar clientes" placeholder="Nombre, empresa, usuario, CUIT o DNI"></div><div id="ct"></div></div>`;
  const load = safe(async () => {
    const q = $('#cq').value, r = await api('GET', `customers?q=${encodeURIComponent(q)}`); if (q !== $('#cq')?.value) return;
    $('#ct').innerHTML = r.length ? `<table><thead><tr><th>Cliente</th><th class="hide-s">CUIT o DNI</th><th>Canales</th><th class="hide-s">Tickets</th><th class="hide-s">Último contacto</th></tr></thead><tbody>${r.map(c => `<tr class="go" data-go="#/clientes/${c.id}"><td><a href="#/clientes/${c.id}"><b>${esc(c.name)}</b></a>${c.company ? `<br><span class="quiet">${esc(c.company)}</span>` : ''}</td><td class="nw hide-s">${c.cuit_fmt || (c.dni ? 'DNI ' + c.dni_fmt : '') || '<span class="quiet">Sin cargar</span>'}</td><td><span class="chx">${(c.channels ?? '').split(',').filter(Boolean).map(k => `<span class="ci ${k}" title="${CH[k]}">${ic(k, 14)}</span>`).join('')}</span></td><td class="nw hide-s">${c.tickets}</td><td class="nw hide-s">${c.last ? ago(c.last) : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty"><h3>Sin resultados</h3><p>Los clientes se crean solos cuando escriben por primera vez.</p></div>';
  });
  $('#cq').oninput = load; await load();
}
async function canalesPage() {
  const c = await api('GET', 'channels'), hook = k => `${c.url ?? 'https://tu-dominio'}/webhook/${k}`;
  const box = (k, text, steps) => { const s = c[k]; return `<section class="conn ${k}"><span class="ci">${ic(k, 21)}</span><div><h2>${CH[k]}</h2><p>${s.status === 'conectado' ? esc(s.detail) + (k === 'mail' ? '. Entran las respuestas a casos y los mails de contactos ya registrados.' : '') : s.status === 'error' ? `<span class="err">${esc(s.detail)}</span>` : text}</p>${s.status === 'conectado' ? '' : `<ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol>`}</div><span class="st c-${s.status.split(' ')[0]}">${esc(s.status[0].toUpperCase() + s.status.slice(1))}</span></section>`; };
  shell('canales').innerHTML = `<div class="page"><h1>Canales</h1><p>De acá entran los mensajes. Las claves se guardan en el archivo <code>.env</code> del servidor, nunca en esta pantalla.</p>
  <section class="conn web"><span class="ci">${ic('web', 21)}</span><div><h2>Formulario</h2><p>Quien lo completa queda como caso, con sus datos. Compartí este enlace:</p>${S.demo ? '<p class="quiet">No disponible en la demo.</p>' : `<p><a class="link" href="/consulta" target="_blank">${esc(c.web.detail)}</a></p><button class="btn ghost small" data-a="copyForm" data-u="${esc(c.web.detail)}">Copiar enlace</button>`}</div><span class="st c-conectado">Conectado</span></section>
  ${box('mail', 'Sirve para responder los casos y recibir lo que contesta cada persona. El resto de la casilla no entra al CRM.', ['Activá la verificación en dos pasos en la cuenta de Google.', 'Creá una contraseña de aplicación.', 'Completá <code>MAIL_USER</code> y <code>MAIL_PASS</code>, y reiniciá el CRM.'])}
  ${box('instagram', 'Recibe los mensajes directos y responde dentro de las 24 horas.', ['Pasá la cuenta a profesional y creá una app en Meta for Developers.', `Usá esta dirección de aviso: <code>${esc(hook('instagram'))}</code>`, 'Completá <code>IG_TOKEN</code>, <code>IG_APP_SECRET</code> y <code>META_VERIFY_TOKEN</code>, y reiniciá el CRM.'])}
  ${box('whatsapp', 'Usa la API oficial de WhatsApp Business. Necesita un número dedicado.', [`Usá esta dirección de aviso: <code>${esc(hook('whatsapp'))}</code>`, 'Completá <code>WA_TOKEN</code>, <code>WA_PHONE_ID</code>, <code>WA_APP_SECRET</code> y <code>META_VERIFY_TOKEN</code>, y reiniciá el CRM.'])}</div>`;
}
async function autoPage() {
  const a = await api('GET', 'auto'), t = (k, n, h) => `<label>${n}<textarea name="${k}" rows="${/menu|ventas|soporte|aviso/.test(k) ? 7 : 3}" maxlength="1000" required>${esc(a[k])}</textarea><small class="quiet">${h}</small></label>`;
  shell('automatico').innerHTML = `<div class="page"><h1>Respuesta automática</h1><p>Se manda por Instagram una sola vez por caso, cuando escribe alguien que todavía no identificamos. Según lo que conteste, el caso pasa a Ventas o a Soporte.</p><form class="form" data-f="auto" style="max-width:640px"><label class="ck"><input type="checkbox" name="on"${a.on ? ' checked' : ''}> Responder automáticamente</label>
  ${t('menu', 'Primer mensaje', 'Tiene que ofrecer las opciones 1 y 2.')}${t('ventas', 'Si contesta 1', 'El caso pasa a Ventas. Pide los datos y qué necesita.')}${t('soporte', 'Si contesta 2', 'El caso pasa a Soporte. Con el CUIT o DNI que mande, su ficha se vincula sola.')}${t('falta_doc', 'Si contó su consulta y falta el documento', 'Se pide una sola vez.')}${t('falta_contacto', 'Si solo falta el mail o teléfono', 'Se pide una sola vez.')}${t('falta_consulta', 'Si mandó sus datos y falta la consulta', 'Se pide una sola vez.')}${t('gracias', 'Cuando está todo', 'La consulta queda cargada en el caso y en el Excel.')}${t('aviso', 'Aviso por mail y WhatsApp', 'Sale una vez por caso, al mail y al teléfono que dejó. {caso} se reemplaza por el número. En WhatsApp sale el texto de la plantilla que apruebe Meta.')}<div class="acts"><button class="btn main">Guardar cambios</button></div></form></div>`;
}
async function equipoPage() {
  const u = S.users = await api('GET', 'users'), adm = S.me.admin && !S.demo;
  shell('equipo').innerHTML = `<div class="page"><h1>Equipo</h1><p>Quiénes pueden entrar, responder y tener tickets asignados.</p><div class="${adm ? 'two' : ''}"><table><thead><tr><th>Persona</th><th class="hide-s">Mail</th><th></th></tr></thead><tbody>${u.map(x => `<tr><td><b>${esc(x.name)}</b>${x.admin ? '<br><span class="quiet">Administra</span>' : ''}</td><td class="hide-s">${esc(x.email)}</td><td>${adm && x.active ? `<button class="link" data-a="otraClave" data-id="${x.id}">Cambiar contraseña</button><br>` : ''}${adm && x.id !== S.me.id ? `<button class="link" data-a="active" data-id="${x.id}" data-v="${x.active ? 0 : 1}">${x.active ? 'Quitar acceso' : 'Dar acceso'}</button>` : x.active ? '' : 'Sin acceso'}</td></tr>`).join('')}</tbody></table>
  ${adm ? `<form class="form" data-f="user"><h2 style="font-size:16.5px">Sumar a alguien</h2><label>Nombre<input name="name" required></label><label>Mail<input name="email" type="email" required></label>${clave('Contraseña inicial', true)}<div class="acts"><button class="btn main">Sumar al equipo</button></div></form>` : ''}</div></div>`;
}
// Campo de contraseña con el ojito para verla.
const OJO = ['<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>', '<path d="M4 4l16 16M9.9 5.7A10.6 10.6 0 0 1 12 5.5C18.4 5.5 22 12 22 12a17 17 0 0 1-3.2 3.8M6.3 7.6A16.5 16.5 0 0 0 2 12s3.6 6.5 10 6.5a10 10 0 0 0 4.3-.9M10 10a2.8 2.8 0 0 0 4 4"/>'];
const clave = (t, nueva) => `<label>${t}<span class="pw"><input name="password" type="password" aria-label="${t}" ${nueva ? 'minlength="10" autocomplete="new-password"' : 'autocomplete="current-password"'} required><button type="button" data-a="ojo" aria-label="Mostrar contraseña" aria-pressed="false">${svg(OJO[0])}</button></span>${nueva ? '<small class="quiet">Al menos 10 caracteres.</small>' : ''}</label>`;
const marco = x => { app.innerHTML = `<div class="login"><form data-f="${x[0]}"><img src="logo-white.png" alt="Klab Soft" style="justify-self:start">${x[1]}</form><div class="art"></div></div>`; $('input:not([type=hidden])')?.focus(); };
const olvidePage = () => marco(['olvide', `<h1>Olvidé mi contraseña</h1><p>Escribí el mail con el que entrás al CRM.</p><label>Mail<input name="email" type="email" autocomplete="username" required></label><button class="btn main">Pedir contraseña nueva</button><button type="button" class="link" data-a="volver">Volver a entrar</button>`]);
const nuevaPage = code => marco(['nueva', `<h1>Elegí una contraseña nueva</h1><p>Vas a entrar directo al CRM.</p><input type="hidden" name="code" value="${code}">${clave('Contraseña nueva', true)}<button class="btn main">Guardar y entrar</button><button type="button" class="link" data-a="olvide">Pedir otro enlace</button>`]);
function loginPage(setup) {
  const code = /^#alta=([a-f0-9]+)/.exec(location.hash)?.[1];
  app.innerHTML = `<div class="login"><form data-f="${setup ? 'setup' : 'login'}"><img src="logo-white.png" alt="Klab Soft" style="justify-self:start">${setup && !code ? '<h1>Falta crear el primer usuario</h1><p>Abrí el enlace que aparece en la ventana donde arrancó el CRM.</p>' : `<h1>${setup ? 'Creá tu usuario' : 'Entrá al CRM'}</h1><p>${setup ? 'Vas a administrar el equipo.' : 'Todos los mensajes de Klab en un solo lugar.'}</p>${setup ? `<input type="hidden" name="code" value="${code}"><label>Nombre<input name="name" autocomplete="name" required></label>` : ''}<label>Mail<input name="email" type="email" autocomplete="username" required></label>${clave('Contraseña', setup)}<button class="btn main">${setup ? 'Crear usuario' : 'Entrar'}</button>${setup || S.demo ? '' : '<button type="button" class="link" data-a="olvide">Olvidé mi contraseña</button>'}`}</form><div class="art"></div></div>`;
}

// ---------- Acciones ----------
const again = async () => { await loadList(); shell('tickets'); await openTicket(S.open.ticket.id); };
const patch = async (p, m) => { await api('PATCH', `tickets/${S.open.ticket.id}`, p); await again(); toast(m); };
const A = {
  shut: () => patch({ status: 'cerrado' }, 'Caso cerrado'), reopen: () => patch({ status: 'abierto' }, 'Caso reabierto'),
  del: () => patch({ deleted: true }, 'Caso movido a Eliminados'), restore: () => patch({ deleted: false }, 'Caso restaurado'),
  purge() { $('.sure').innerHTML = '<div class="hint"><p>Se borran el caso, sus mensajes y sus archivos. No se puede deshacer.</p><div><button class="btn main small" data-a="purgeYes">Borrar para siempre</button><button class="btn ghost small" data-a="purgeNo">Cancelar</button></div></div>'; },
  purgeNo() { $('.sure').innerHTML = ''; },
  async purgeYes() { const id = S.open.ticket.id; S.open = null; await api('DELETE', `tickets/${id}`); S.view = 'papelera'; if (location.hash === '#/v/papelera') await route(); else location.hash = '#/v/papelera'; toast('Caso borrado'); },
  async excel() {
    const b = window.KLAB_DEMO ? new Blob([await api('GET', 'excel')]) : await fetch('/api/excel', { headers: { 'X-Klab': '1' } }).then(r => { if (!r.ok) throw new Error('No se pudo armar el Excel'); return r.blob(); });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: 'Seguimiento de clientes.xlsx' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Excel descargado');
  },
  porWa() { afuera('WhatsApp', x => `https://wa.me/${S.open.ticket.phone}?${new URLSearchParams({ text: x })}`); },
  porMail() { const t = S.open.ticket; afuera('Gmail', x => `https://mail.google.com/mail/?${new URLSearchParams({ ...(S.casilla && { authuser: S.casilla }), view: 'cm', fs: 1, to: t.email, su: `Tu consulta en Klab Soft [#${t.id}]`, body: x })}`); },
  clip() { $('#fl').click(); }, unfile(b) { S.files[S.open.ticket.id].splice(+b.dataset.i, 1); drawFiles(); },
  tagging() { S.tagging = !S.tagging; drawThread(); if (S.tagging && isDesk()) $('#nt').focus(); },
  addtag: b => ponTags([...S.open.ticket.tags, b.dataset.t]), untag: b => ponTags(S.open.ticket.tags.filter(x => x !== b.dataset.t)),
  reply() { S.note = false; drawComp(); $('#body').focus(); }, note() { S.note = true; drawComp(); $('#body').focus(); },
  async one() { S.all = false; drawThread(); }, async all() { S.all = true; await openTicket(S.open.ticket.id); },
  mails() { S.all = 'mails'; const f = $('.thread .flow'); if (f) f.dataset.k = ''; drawThread(); },
  async copyForm(b) { await navigator.clipboard.writeText(b.dataset.u); toast('Enlace copiado'); },
  info() { $('.desk')?.classList.toggle('info'); },
  accept: b => saveDoc(b.dataset.c, true), cancel() { $('.slot').innerHTML = ''; },
  async dismiss(b) { await api('POST', `identities/${b.dataset.id}/dismiss`, { cuit: b.dataset.c }); await route(); },
  async unlink(b) { await api('POST', `identities/${b.dataset.id}/unlink`, {}); await route(); toast('Canal separado en su propia ficha'); },
  edit() { const c = S.cust, p = $('.panel'); p.innerHTML = `<h2>Editar ficha</h2><form class="form" data-f="cust"><label>Nombre<input name="name" value="${esc(c.name)}" required></label><label>Empresa<input name="company" value="${esc(c.company)}"></label><label>CUIT<input name="cuit" inputmode="numeric" value="${c.cuit_fmt}"></label><label>DNI<input name="dni" inputmode="numeric" value="${c.dni_fmt}"></label><label>Mail<input name="email" type="email" value="${esc(c.email)}"></label><label>Teléfono<input name="phone" type="tel" value="${esc(c.phone)}"></label><label>Notas<textarea name="notes" rows="5">${esc(c.notes)}</textarea></label><div class="acts"><button class="btn main small">Guardar</button><button type="button" class="btn ghost small" data-a="closeEdit">Cancelar</button></div><div class="slot"></div></form>`; $('input', p).focus(); },
  closeEdit() { document.activeElement?.blur(); drawPanel($('.panel'), S.cust); },
  async active(b) { await api('PATCH', `users/${b.dataset.id}`, { active: b.dataset.v === '1' }); await equipoPage(); },
  ojo(b) { const i = b.previousElementSibling, ver = i.type === 'password'; i.type = ver ? 'text' : 'password'; b.innerHTML = svg(OJO[+ver]); b.setAttribute('aria-pressed', ver); b.setAttribute('aria-label', ver ? 'Ocultar contraseña' : 'Mostrar contraseña'); },
  olvide: () => olvidePage(), volver() { location.hash = ''; location.reload(); },
  otraClave(b) { const u = S.users.find(x => x.id === +b.dataset.id), yo = u.id === S.me.id, f = $('.two .form'); f.dataset.f = 'otraClave'; f.innerHTML = `<h2 style="font-size:16.5px">${yo ? 'Cambiar mi contraseña' : `Contraseña nueva para ${esc(u.name)}`}</h2><input type="hidden" name="id" value="${u.id}"><p class="quiet">${yo ? 'En los otros dispositivos vas a tener que entrar de nuevo.' : 'Pasásela vos. La va a necesitar para volver a entrar.'}</p>${clave('Contraseña nueva', true)}<div class="acts"><button class="btn main">Guardar contraseña</button><button type="button" class="btn ghost" data-a="equipo">Cancelar</button></div>`; f.scrollIntoView({ block: 'nearest' }); $('.pw input', f).focus(); },
  equipo: () => equipoPage(),
  async logout() { await api('POST', 'logout', {}); location.hash = ''; location.reload(); },
  async sim() { const r = await api('POST', 'demo', {}); location.hash = `#/t/${r.ticketId}`; toast('Entró un mensaje de Instagram'); },
};
const ponTags = async tags => { await api('PATCH', `tickets/${S.open.ticket.id}`, { tags }); S.tags = await api('GET', 'tags'); await again(); };
const F = {
  async tag(d) { if (!d.tag.trim()) return; $('#nt').value = ''; await ponTags([...S.open.ticket.tags, d.tag]); $('#nt')?.focus(); },
  doc: d => saveDoc(d.doc, false),
  async auto(d) { await api('PATCH', 'auto', { ...d, on: d.on === 'on' }); toast('Cambios guardados'); },
  async cust(d) {
    const c = S.cust, ch = ['cuit', 'dni'].filter(k => d[k].replace(/\D/g, '') !== (c[k] ?? ''));
    if (ch.some(k => !d[k].trim())) throw new Error('El CUIT y el DNI no se pueden borrar, solo corregir');
    await api('PATCH', `customers/${c.id}`, { name: d.name, company: d.company, notes: d.notes, email: d.email, phone: d.phone }); document.activeElement?.blur();
    for (const k of ch) await saveDoc(d[k], false);
    if (!ch.length) { await route(); toast('Ficha guardada'); }
  },
  async user(d) { await api('POST', 'users', d); await equipoPage(); toast(`${d.name} ya puede entrar`); },
  async olvide(d) {
    const r = await api('POST', 'olvide', d);
    marco(['', r.por === 'mail' ? `<h1>Revisá tu mail</h1><p>Si ${esc(d.email)} tiene usuario, te llega un enlace para elegir una contraseña nueva. Vence en 30 minutos.</p><button type="button" class="btn main" data-a="volver">Volver a entrar</button>`
      : '<h1>Pedile una nueva a quien administra</h1><p>El CRM todavía no puede mandar mails. Un administrador te la cambia desde Equipo, con "Cambiar contraseña".</p><p style="margin-top:0">Si administrás vos, el enlace para elegir otra está en los registros (Logs) de Render. Vence en 30 minutos.</p><button type="button" class="btn main" data-a="volver">Volver a entrar</button>']);
  },
  async nueva(d) { await api('POST', 'clave', d); location.hash = ''; location.reload(); },
  async otraClave(d) { await api('PATCH', `users/${d.id}`, { password: d.password }); await equipoPage(); toast('Contraseña cambiada'); },
  async login(d) { await api('POST', 'login', d); location.reload(); }, async setup(d) { await api('POST', 'setup', d); location.hash = ''; location.reload(); },
};
// Mientras el canal no está conectado: abre WhatsApp o Gmail con el texto escrito y deja la nota lista para guardar.
function afuera(por, url) {
  const x = $('#body').value.trim(); if (!x) { $('#body').focus(); return toast('Primero escribí la respuesta'); }
  open(url(x).replace(/\+/g, '%20'), '_blank', 'noopener');
  $('#body').value = S.drafts[S.open.ticket.id] = `Respondido por ${por}: ${x}`; S.note = true; drawComp();
  toast('Cuando lo mandes, tocá Guardar nota para que quede en el caso');
}
async function sendReply() {
  const id = S.open.ticket.id, body = $('#body').value, btn = $('.comp .btn.main'), note = S.note, files = S.files[id] ?? [];
  if (!body.trim() && !files.length) return $('#body').focus(); if (btn.disabled) return;
  btn.disabled = true; btn.textContent = note ? 'Guardando…' : 'Enviando…';
  try { await api('POST', `tickets/${id}/reply`, { body, note, status: $('#next').value || undefined, ...(files.length && { files: files.map(f => ({ name: f.name, data: f.url.split(',')[1] })) }) }); delete S.drafts[id]; delete S.files[id]; if (S.open?.ticket.id === id) { $('#body').value = ''; $('#next').value = ''; S.note = false; $('.thread .flow').dataset.k = ''; } toast(note ? 'Nota guardada' : 'Mensaje enviado'); }
  finally { if (S.open?.ticket.id === id && $('.comp')) await again(); }
}
addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (b && A[b.dataset.a]) return safe(A[b.dataset.a])(b);
  const c = e.target.closest('[data-ch]'); if (c) { S.channel = c.dataset.ch; document.querySelectorAll('[data-ch]').forEach(x => x.setAttribute('aria-pressed', x === c)); return safe(async () => { await loadList(); drawList(); })(); }
  const g = e.target.closest('[data-go]'); if (g && !e.target.closest('a')) location.hash = g.dataset.go;
});
addEventListener('submit', e => { e.preventDefault(); if (e.target.matches('.comp')) return safe(sendReply)(); const f = e.target.dataset.f, b = $('.btn', e.target); if (!F[f]) return; b && (b.disabled = true); safe(F[f])(Object.fromEntries(new FormData(e.target))).finally(() => b && (b.disabled = false)); });
addEventListener('change', e => {
  if (e.target.matches('.mview')) location.hash = `#/v/${e.target.value}`;
  if (e.target.id === 'fl') { const l = [...e.target.files]; e.target.value = ''; return safe(addFiles)(l); }
  if (e.target.dataset.mv) return safe(mover)(+e.target.dataset.mv, e.target.value);
  if (e.target.dataset.bf) { S.bf[e.target.dataset.bf] = e.target.value.trim(); return drawBoard(); }
  const p = e.target.dataset.p; if (p) safe(async () => { try { await api('PATCH', `tickets/${S.open.ticket.id}`, { [p]: p === 'assignee_id' ? (e.target.value ? +e.target.value : null) : e.target.value }); } finally { await again(); } })();
});
let qt; addEventListener('input', e => {
  if (e.target.id === 'body') S.drafts[S.open.ticket.id] = e.target.value;
  if (e.target.id === 'bq') { S.bf.q = e.target.value; drawBoard(); }
  if (e.target.id === 'q') { S.q = e.target.value; clearTimeout(qt); qt = setTimeout(safe(async () => { await loadList(); drawList(); }), 180); }
});
addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.id === 'body') { e.preventDefault(); safe(sendReply)(); } if (e.key === 'Escape') $('.desk')?.classList.remove('info'); });

const route = safe(async () => {
  const [, a, b] = location.hash.split('/');
  if (a === 't' && +b) return ticketsPage(+b);
  if (a === 'estados') return estadosPage();
  if (a === 'clientes') return clientesPage(+b || null);
  if (a === 'canales') return canalesPage();
  if (a === 'automatico') return autoPage();
  if (a === 'equipo') return equipoPage();
  if (VIEWS[b]) S.view = b;
  return ticketsPage(null);
});
let lt; const live = () => { clearTimeout(lt); lt = setTimeout(safe(async () => { if (S.section === 'estados' && $('.board')) { if (drag) { S.late = true; return; } return estadosPage(); } if (S.section !== 'tickets' || !$('.desk')) return; await loadList(); shell('tickets'); if (S.open) await openTicket(S.open.ticket.id); else drawList(); }), 150); };
(async () => {
  try {
    const m = await api('GET', 'me'); S.demo = m.demo; S.casilla = m.casilla;
    const nueva = () => /^#clave=([a-f0-9]{64})$/.exec(location.hash)?.[1];
    addEventListener('hashchange', () => nueva() && location.reload());
    if (nueva() && !S.demo) return nuevaPage(nueva());
    if (!m.user) return loginPage(m.setup);
    S.me = m.user;
    if (S.demo && !location.hash) history.replaceState(null, '', '#/t/2');
    addEventListener('hashchange', route);
    if (window.KLAB_DEMO) window.KLAB_DEMO.listen(live); else { const s = new EventSource('/api/stream'); s.onmessage = live; let first = true; s.onopen = () => { if (!first) live(); first = false; }; }
    await route();
  } catch (e) { app.innerHTML = `<div class="empty"><h2>No se pudo abrir el CRM</h2><p>${esc(e.message)}</p><a class="btn ghost" href=".">Reintentar</a></div>`; }
})();
