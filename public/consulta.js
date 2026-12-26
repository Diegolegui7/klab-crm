const $ = s => document.querySelector(s), form = $('form'), error = $('.error'), boton = $('button');
// Un solo identificador por consulta: si se corta la conexión y se reenvía, no se duplica el caso.
const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const de = new URLSearchParams(location.search).get('de') ?? '';
const como = (tel, mail) => `Nos vamos a contactar con vos ${[tel && `por WhatsApp al ${tel}`, mail && `por mail a ${mail}`].filter(Boolean).join(' y ')}.`;
const limpiar = () => { error.hidden = true; for (const e of document.querySelectorAll('.mal')) { e.classList.remove('mal'); e.querySelectorAll('[aria-invalid]').forEach(i => i.removeAttribute('aria-invalid')); } };
form.addEventListener('input', limpiar);
form.addEventListener('change', e => { if (e.target.name === 'area') $('#que').textContent = e.target.value === 'soporte' ? '¿Qué está fallando?' : '¿Qué necesitás?'; });
form.addEventListener('submit', async e => {
  e.preventDefault(); limpiar(); boton.disabled = true; boton.textContent = 'Enviando…';
  try {
    const r = await fetch('/api/consulta', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Klab': '1' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), id, de }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error ?? 'No pudimos enviar tu consulta. Probá de nuevo.'), { campo: j.campo });
    $('#caso').textContent = j.caso; $('#como').textContent = como(form.telefono.value.trim(), form.mail.value.trim()); form.hidden = true; $('#listo').hidden = false; $('#listo').focus(); scrollTo(0, 0);
  } catch (x) {
    error.textContent = x instanceof TypeError ? 'No hay conexión. Lo que escribiste sigue acá: probá de nuevo.' : x.message; error.hidden = false;
    const c = x.campo && $(`[data-campo="${x.campo}"]`), i = c?.querySelector('input,textarea');
    if (c) { c.classList.add('mal'); i.setAttribute('aria-invalid', 'true'); i.focus(); }
  } finally { boton.disabled = false; boton.textContent = 'Enviar consulta'; }
});
