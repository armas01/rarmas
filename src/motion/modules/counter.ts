import type { MotionModule } from '../types';

export const counter: MotionModule = (el, { gsap, options }) => {
  const to = Number(options.to);
  const suffix = options.suffix ?? '';
  if (!Number.isFinite(to)) return;
  const finalText = to + suffix;
  // The code can arrive after the number has been read (slow line): never take it back to zero.
  const box = el.getBoundingClientRect();
  if (box.height && box.top < window.innerHeight) {
    el.dataset.motionState = 'done';
    return;
  }
  el.textContent = '0' + suffix;
  const state = { v: 0 };
  const tween = gsap.to(state, {
    v: to,
    duration: 1.6,
    ease: 'power3.out',
    scrollTrigger: { trigger: el, start: 'top 90%', once: true },
    onUpdate: () => {
      el.textContent = Math.round(state.v) + suffix;
    },
    onComplete: () => {
      el.textContent = finalText;
      el.dataset.motionState = 'done';
    },
  });
  return () => {
    tween.scrollTrigger?.kill();
    tween.kill();
    el.textContent = finalText;
  };
};
