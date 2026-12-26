const W = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const PRE = new Set(['20', '23', '24', '25', '26', '27', '30', '33', '34']);
export function digit(ten) {
  const r = 11 - ([...ten].reduce((s, c, i) => s + c * W[i], 0) % 11);
  return r === 11 ? 0 : r === 10 ? null : r;
}
export function normCuit(v) {
  const d = String(v ?? '').replace(/[\s.\-]/g, '');
  if (!/^\d{11}$/.test(d) || !PRE.has(d.slice(0, 2))) return null;
  return digit(d.slice(0, 10)) === Number(d[10]) ? d : null;
}
export const fmtCuit = c => c ? `${c.slice(0, 2)}-${c.slice(2, 10)}-${c[10]}` : '';
// Saca lo citado de un mail para no leer el CUIT de una firma vieja (ni el nuestro).
export function fresh(text) {
  const out = [];
  for (const l of String(text).split(/\r?\n/)) {
    if (/^\s*(El .{5,200} escribió:|On .{5,200} wrote:|-{2,}\s*(Mensaje original|Original Message|Forwarded message))/i.test(l)) break;
    if (!/^\s*>/.test(l)) out.push(l);
  }
  return out.join('\n');
}
export function findCuits(text) {
  const m = fresh(text).match(/(?<!\d)\d{2}[-.\s]?\d{2}\.?\d{3}\.?\d{3}[-.\s]?\d(?!\d)/g) ?? [];
  return [...new Set(m.map(normCuit).filter(Boolean))];
}

export function normDni(v) {
  const d = String(v ?? '').replace(/[\s.]/g, '').replace(/^0+/, '');
  return /^\d{7,8}$/.test(d) ? d : null;
}
export const fmtDni = d => d ? d.replace(/\B(?=(\d{3})+$)/g, '.') : '';
// El CUIT de una persona lleva su DNI adentro; el de una empresa (30, 33, 34) no.
export const dniOf = cuit => /^2/.test(cuit ?? '') ? normDni(cuit.slice(2, 10)) : null;
export const parseDoc = v => { const cuit = normCuit(v); if (cuit) return { type: 'cuit', value: cuit }; const dni = normDni(v); return dni ? { type: 'dni', value: dni } : null; };
export const fmtDoc = v => v?.length === 11 ? `CUIT ${fmtCuit(v)}` : `DNI ${fmtDni(v)}`;
// El DNI no tiene dígito verificador: solo se toma si lo nombran, o si se lo pedimos y contestan el número solo.
export function findDocs(text, asked = false) {
  const t = fresh(text), out = findCuits(t);
  for (const m of t.matchAll(/(?:\bd\.?\s?n\.?\s?i\b|\bdocumento\b)[^\d\n]{0,15}(\d{1,2}\.?\d{3}\.?\d{3})(?![\d-])/gi)) out.push(normDni(m[1]));
  if (asked && !out.length && /^\s*\d{1,2}\.?\d{3}\.?\d{3}\s*$/.test(t)) out.push(normDni(t.trim()));
  const cuits = out.filter(d => d?.length === 11);
  return [...new Set(out.filter(d => d && !cuits.some(c => dniOf(c) === d)))];
}
