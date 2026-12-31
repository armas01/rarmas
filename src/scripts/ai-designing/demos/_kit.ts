// Shared by the demos: builds a stage from static markup, and undoes everything on cleanup.
// Only the fixed strings written in the demo files go through innerHTML.

// :where() keeps these at zero specificity, so any rule in a demo's own CSS wins.
const base = `
:where([data-demo] .dm){position:relative;width:100%;max-width:240px;height:140px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--space-2);font-size:.8125rem;line-height:1.3;user-select:none}
:where([data-demo] .dm button){min-height:44px;min-width:44px;padding:0 var(--space-4);border:1px solid var(--line);border-radius:var(--radius-pill);background:var(--surface-2);color:var(--text);font-weight:600;cursor:pointer;touch-action:manipulation}
:where([data-demo] .dm button:hover){border-color:var(--muted)}
`;

function addStyle(name: string, css: string) {
  if (document.querySelector(`style[data-demo-style="${name}"]`)) return;
  const style = document.createElement('style');
  style.dataset.demoStyle = name;
  style.textContent = css;
  document.head.append(style);
}

export function stage(el: HTMLElement, name: string, css: string, html: string) {
  addStyle('base', base);
  addStyle(name, css);
  el.innerHTML = `<div class="dm dm-${name}">${html}</div>`;
  const root = el.firstElementChild as HTMLElement;
  const abort = new AbortController();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  return {
    root,
    $: <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!,
    $$: <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel)),
    on<K extends keyof HTMLElementEventMap>(
      target: Element,
      type: K,
      fn: (event: HTMLElementEventMap[K]) => void,
    ) {
      target.addEventListener(type, fn as EventListener, { signal: abort.signal });
    },
    later(fn: () => void, ms: number) {
      const id = setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    },
    clear(id: ReturnType<typeof setTimeout> | undefined) {
      if (id === undefined) return;
      clearTimeout(id);
      timers.delete(id);
    },
    anim(target: Element, frames: Keyframe[], ms: number, options: KeyframeAnimationOptions = {}) {
      return target.animate(frames, {
        duration: ms,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        ...options,
      });
    },
    /** Picks the string for the page language. */
    t: (en: string, es: string) => (document.documentElement.lang.startsWith('es') ? es : en),
    cleanup() {
      abort.abort();
      timers.forEach(clearTimeout);
      timers.clear();
      root.getAnimations?.({ subtree: true }).forEach((a) => a.cancel());
      el.innerHTML = '';
    },
  };
}
