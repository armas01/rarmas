/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, afterEach } from 'vitest';
import trail, { LINE } from '../../src/motion/visuals/trail';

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

describe('trail', () => {
  it('is one continuous line', () => {
    const ends = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const start = (d: string) => ends(d).slice(0, 2);
    const end = (d: string) => ends(d).slice(-2);
    expect(start(LINE.tennis)).toEqual(end(LINE.ski));
    expect(start(LINE.hike)).toEqual(end(LINE.tennis));
  });

  // A frame can carry a timestamp taken before the loop was started.
  it('does not freeze the ski line on a first frame earlier than the start', () => {
    stubBrowser();
    const el = document.createElement('div');
    el.innerHTML =
      '<svg>' +
      ['ski', 'tennis', 'hike']
        .map((s) => `<g data-seg="${s}"><path class="draw"></path><g data-traveller></g></g>`)
        .join('') +
      '</svg><div role="group"><button data-pick="ski" hidden></button></div>';
    for (const path of el.querySelectorAll('path')) {
      Object.assign(path, {
        getTotalLength: () => 100,
        getPointAtLength: (l: number) => ({ x: l, y: l }),
      });
    }
    const stop = trail(el, {} as any) as () => void;
    frames.shift()!(performance.now() - 500);
    const line = el.querySelector<SVGElement>('[data-seg="ski"] .draw')!;
    expect(line.style.strokeDashoffset).toBe('100');

    const button = el.querySelector('button')!;
    expect(button.hidden).toBe(false);
    button.click();
    expect(el.dataset.chosen).toBe('ski');
    stop();
    expect(el.dataset.chosen).toBeUndefined();
    expect(button.hidden).toBe(true);
  });
});
