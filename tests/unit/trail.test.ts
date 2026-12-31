/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, afterEach } from 'vitest';
import trail from '../../src/motion/visuals/trail';
import arm from '../../src/motion/visuals/arm';

let frames: ((now: number) => void)[] = [];
function stubBrowser() {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: (now: number) => void) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private cb: (e: any[]) => void) {}
      observe() {
        this.cb([{ isIntersecting: true, intersectionRatio: 1 }]);
      }
      disconnect() {}
    },
  );
}
afterEach(() => vi.unstubAllGlobals());

// A frame can carry a timestamp taken before the loop was started.
const early = () => performance.now() - 500;

describe('a first frame earlier than the start', () => {
  it('does not freeze the ski line', () => {
    stubBrowser();
    const el = document.createElement('div');
    el.innerHTML =
      '<svg>' +
      ['ski', 'tennis', 'hike']
        .map((s) => `<g data-seg="${s}"><path class="draw"></path><g data-traveller></g></g>`)
        .join('') +
      '</svg><div role="group"><button data-pick="ski"></button></div>';
    for (const path of el.querySelectorAll('path')) {
      Object.assign(path, {
        getTotalLength: () => 100,
        getPointAtLength: (l: number) => ({ x: l, y: l }),
      });
    }
    trail(el, {} as any);
    frames.shift()!(early());
    const line = el.querySelector<SVGElement>('[data-seg="ski"] .draw')!;
    expect(line.style.strokeDashoffset).toBe('100');
  });

  it('does not push the arm backwards', () => {
    stubBrowser();
    const el = document.createElement('div');
    el.innerHTML = '<svg><g data-part="wrist"></g></svg><button></button>';
    arm(el, {} as any);
    const wrist = () => el.querySelector('[data-part="wrist"]')!.getAttribute('transform');
    const first = performance.now() + 20;
    frames.shift()!(first);
    frames.shift()!(first + 30);
    const moving = wrist();
    frames.shift()!(first - 500);
    expect(wrist()).toBe(moving);
  });
});

// Safari does not focus a button that is tapped or clicked.
describe('a press on the gripper button that gives it no focus', () => {
  it('does what the button said when the press began', () => {
    stubBrowser();
    const el = document.createElement('div');
    el.dataset.labelGrip = 'Close';
    el.dataset.labelRelease = 'Open';
    el.innerHTML = '<svg></svg><button></button>';
    arm(el, {} as any);
    const button = el.querySelector('button')!;
    let now = performance.now() + 20;
    for (let i = 0; i < 400 && el.dataset.grip !== 'closed'; i++) frames.shift()!((now += 30));
    expect([el.dataset.grip, button.textContent]).toEqual(['closed', 'Close']);
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    button.click();
    expect([el.dataset.grip, button.textContent]).toEqual(['closed', 'Open']);
  });
});
