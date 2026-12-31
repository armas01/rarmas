const NOISE = 'ABCDEFGHJKLMNPQRSTUVXYZ0123456789#%&';
const STEP = 45;

/**
 * Works a line of text out letter by letter. Every letter keeps the width it ends with, so nothing
 * around it moves, and screen readers only ever meet the finished text.
 */
export function decode(el: HTMLElement, win: Window): void {
  const doc = el.ownerDocument;
  const text = el.textContent ?? '';
  const spoken = doc.createElement('span');
  spoken.className = 'visually-hidden';
  spoken.textContent = text;
  const shown = doc.createElement('span');
  shown.setAttribute('aria-hidden', 'true');
  const letters: { node: HTMLElement; is: string }[] = [];
  text.split(' ').forEach((part, i) => {
    if (i) shown.append(' ');
    const word = doc.createElement('span');
    word.className = 'word';
    for (const is of part) {
      const node = doc.createElement('i');
      node.textContent = is;
      word.append(node);
      letters.push({ node, is });
    }
    // A word too long for the line has to break as it did before.
    if (part.length > 18) word.style.whiteSpace = 'normal';
    shown.append(word);
  });
  el.replaceChildren(spoken, shown);
  const widths = letters.map(({ node }) => node.getBoundingClientRect().width);
  letters.forEach(({ node }, i) => (node.style.width = `${widths[i]}px`));

  // About a second in all, however long the text.
  const pace = Math.min(1, 18 / letters.length);
  const frame = (step: number) => {
    let pending = false;
    letters.forEach(({ node, is }, i) => {
      const settled = step >= 5 + i * pace;
      pending ||= !settled;
      node.classList.toggle('noise', !settled);
      node.textContent = settled ? is : NOISE[Math.floor(Math.random() * NOISE.length)];
    });
    if (pending) win.setTimeout(() => frame(step + 1), STEP);
    else el.textContent = text;
  };
  frame(0);
}
