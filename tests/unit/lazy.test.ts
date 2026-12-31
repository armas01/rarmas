/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { lazyVisual } from '../../src/motion/lazy';

let observers: { cb: (e: any[]) => void; options: any; disconnected: boolean }[] = [];
const near = () => observers.forEach((o) => !o.disconnected && o.cb([{ isIntersecting: true }]));
const flush = () => new Promise((r) => setTimeout(r));

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      entry;
      constructor(cb: (e: any[]) => void, options: any) {
        this.entry = { cb, options, disconnected: false };
        observers.push(this.entry);
      }
      observe() {}
      disconnect() {
        this.entry.disconnected = true;
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const ctx = {} as any;

describe('lazyVisual', () => {
  it('a chapter visual loads when #beyond nears or anything in it gets focus', async () => {
    document.body.innerHTML = '<section id="beyond"><button></button><div></div></section>';
    const section = document.querySelector('section')!;
    const visual = document.querySelector('div')!;
    const load = vi.fn(async () => ({ default: vi.fn() }));
    const observed: Element[] = [];
    IntersectionObserver.prototype.observe = (el: Element) => void observed.push(el);
    lazyVisual(load)(visual, ctx);
    expect(observed).toEqual([section]);
    section.querySelector('button')!.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    near();
    await flush();
    expect(load).toHaveBeenCalledOnce();
    document.body.innerHTML = '';
  });
  it('loads only when near', async () => {
    const el = document.createElement('div');
    const cleanup = vi.fn();
    const init = vi.fn(() => cleanup);
    const load = vi.fn(async () => ({ default: init }));
    const stop = lazyVisual(load)(el, ctx) as () => void;
    expect(observers[0].options.rootMargin).toBe('300px');
    observers[0].cb([{ isIntersecting: false }]);
    expect(load).not.toHaveBeenCalled();
    near();
    near();
    await flush();
    expect(load).toHaveBeenCalledOnce();
    expect(init).toHaveBeenCalledWith(el, ctx);
    stop();
    expect(cleanup).toHaveBeenCalledOnce();
  });
  it('cleanup before load prevents init', async () => {
    const init = vi.fn();
    const load = vi.fn(async () => ({ default: init }));
    const stopEarly = lazyVisual(load)(document.createElement('div'), ctx) as () => void;
    stopEarly();
    expect(observers[0].disconnected).toBe(true);
    expect(load).not.toHaveBeenCalled();
    const stopLoading = lazyVisual(load)(document.createElement('div'), ctx) as () => void;
    near();
    stopLoading();
    await flush();
    expect(init).not.toHaveBeenCalled();
  });
  it('failed load marks the element done', async () => {
    const el = document.createElement('div');
    lazyVisual(() => Promise.reject(new Error('offline')))(el, ctx);
    near();
    await flush();
    expect(el.dataset.motionState).toBe('done');
  });
  it('a module that throws half-way leaves no inline styles behind', async () => {
    const el = document.createElement('div');
    lazyVisual(async () => ({
      default: (target) => {
        target.style.opacity = '0';
        target.style.transform = 'scale(0)';
        throw new Error('set-up failed');
      },
    }))(el, ctx);
    near();
    await flush();
    expect(el.getAttribute('style')).toBeFalsy();
    expect(el.dataset.motionState).toBe('done');
  });
});
