// Motion entry for the Card: only what that screen uses, without SplitText or smooth scroll,
// so it opens fast on a phone with a bad signal.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { SplitText } from 'gsap/SplitText';
import { createRegistry } from './registry';
import { revealUp } from './modules/reveal-up';
import { tilt } from './modules/tilt';
import { reducedMotion, finePointer } from './prefers';

gsap.registerPlugin(ScrollTrigger);
gsap.config({ force3D: 'auto' });
createRegistry({
  modules: { 'reveal-up': revealUp, tilt },
  // No Card module splits text.
  deps: {
    gsap,
    ScrollTrigger,
    SplitText: undefined as unknown as typeof SplitText,
    finePointer: finePointer(),
  },
  reduced: reducedMotion(),
  reducedSafe: new Set(['reveal-up']),
}).start();
document.documentElement.classList.add('motion-ready');
