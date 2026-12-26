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
