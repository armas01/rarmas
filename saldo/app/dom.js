/** Builds an element. Text is always text: nothing from an email or a PDF can become HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(
    ...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''),
  );
  return el;
}
export const money = (n) =>
  `${Math.round(n) < 0 ? '−$' : '$'}${Math.abs(Math.round(n)).toLocaleString('es-CL')}`;
export const dollars = (cents) =>
  `${cents < 0 ? '−' : ''}US$${(Math.abs(cents) / 100).toLocaleString('es-CL', { minimumFractionDigits: 2 })}`;
export function shortDay(day, year = false) {
  return new Date(day * 86400000).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(year && { year: 'numeric' }),
  });
}
