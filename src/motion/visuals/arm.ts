import type { MotionModule } from '../types';

type Point = { x: number; y: number };

/**
 * Inverse kinematics of a two-link arm with its base at the origin (x right, y up, radians).
 * `elbow` is measured from the first link. The elbow bends upward on either side of the base.
 */
export function solveArm(
  target: Point,
  l1: number,
  l2: number,
): { shoulder: number; elbow: number; reached: boolean } {
  const distance = Math.hypot(target.x, target.y);
  const d = Math.min(l1 + l2, Math.max(Math.abs(l1 - l2), distance));
  const cos = Math.min(1, Math.max(-1, (d * d - l1 * l1 - l2 * l2) / (2 * l1 * l2)));
  const elbow = (target.x >= 0 ? -1 : 1) * Math.acos(cos);
  const shoulder =
    Math.atan2(target.y, target.x) - Math.atan2(l2 * Math.sin(elbow), l1 + l2 * Math.cos(elbow));
  return { shoulder, elbow, reached: Math.abs(d - distance) < 1e-9 };
}

// Geometry of the drawing (Agents.astro, viewBox 400 x 300), shared so its still pose matches.
export const SHOULDER = { x: 112, y: 168 };
export const L1 = 92;
export const L2 = 84;
/** The gripper hangs level: the gripping point is always this far below the wrist. */
const DROP = 30;
/** Where the gripping point may go. The bottom is the height of a page standing on the bench. */
const WORK = { left: 150, right: 300, top: 116, bottom: 220 };
/** Half distance between the fingers: open, around the part, shut on nothing. */
const GAP = { open: 15, part: 10, shut: 3 };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const n = (v: number) => Math.round(v * 100) / 100;
const deg = (rad: number) => n((rad * 180) / Math.PI);

/** SVG attributes of every moving piece for a gripping point. */
export function armFrame(tool: Point) {
  const { shoulder, elbow } = solveArm({ x: tool.x - SHOULDER.x, y: SHOULDER.y - (tool.y - DROP) }, L1, L2);
  const fore = shoulder + elbow;
  const joint = {
    x: SHOULDER.x + L1 * Math.cos(shoulder),
    y: SHOULDER.y - L1 * Math.sin(shoulder),
  };
  const wrist = { x: joint.x + L2 * Math.cos(fore), y: joint.y - L2 * Math.sin(fore) };

  /** A point `along` a link (0 to 1) and `off` units to its upper side. */
  const beside = (from: Point, angle: number, length: number, along: number, off: number) =>
    `${n(from.x + length * along * Math.cos(angle) - off * Math.sin(angle))} ${n(
      from.y - length * along * Math.sin(angle) - off * Math.cos(angle),
    )}`;
  const arc = (centre: Point, radius: number, from: number, to: number) => {
    const at = (a: number) => `${n(centre.x + radius * Math.cos(a))} ${n(centre.y - radius * Math.sin(a))}`;
    return `M ${at(from)} A ${radius} ${radius} 0 0 ${to > from ? 0 : 1} ${at(to)}`;
  };
  const label = (centre: Point, radius: number, angle: number) => ({
    x: n(centre.x + radius * Math.cos(angle)),
    y: n(centre.y - radius * Math.sin(angle) + 3),
  });

  // The elbow angle reads off the upper side of the upper arm; too small an angle shows none.
  const bend = Math.abs(deg(elbow));

  return {
    /** The gripping point the fingers really have, also when the target is out of reach. */
    tool: { x: wrist.x, y: wrist.y + DROP },
    upper: `translate(${SHOULDER.x} ${SHOULDER.y}) rotate(${-deg(shoulder)})`,
    fore: `translate(${n(joint.x)} ${n(joint.y)}) rotate(${-deg(fore)})`,
    elbow: `translate(${n(joint.x)} ${n(joint.y)})`,
    wrist: `translate(${n(wrist.x)} ${n(wrist.y)})`,
    cable: [
      `M ${SHOULDER.x - 20} ${SHOULDER.y + 34}`,
      `C ${SHOULDER.x - 38} ${SHOULDER.y + 18} ${SHOULDER.x - 30} ${SHOULDER.y - 22} ${beside(SHOULDER, shoulder, L1, 0.3, 17)}`,
      `L ${beside(SHOULDER, shoulder, L1, 0.7, 13)}`,
      `C ${beside(SHOULDER, shoulder, L1, 1, 34)} ${beside(joint, fore, L2, 0, 30)} ${beside(joint, fore, L2, 0.32, 11)}`,
      `L ${beside(joint, fore, L2, 0.74, 9)}`,
      `Q ${n(wrist.x - 3)} ${n(wrist.y - 19)} ${n(wrist.x)} ${n(wrist.y - 8)}`,
    ].join(' '),
    shoulderArc: arc(SHOULDER, 36, 0, shoulder),
    elbowArc: arc(joint, 27, shoulder, fore),
    reference: `M ${beside(joint, shoulder, 1, 17, 0)} L ${beside(joint, shoulder, 1, 34, 0)}`,
    // Kept below the reference line, clear of the upper arm.
    shoulderLabel: { x: SHOULDER.x + 40, y: SHOULDER.y + 14, text: `${Math.round(deg(shoulder))}°` },
    elbowLabel: {
      ...label(joint, 40, shoulder + Math.PI / 2),
      text: bend < 8 ? '' : `${Math.round(bend)}°`,
    },
  };
}

type Step = { to: Point; closed: boolean; seconds: number };

/** One pick-and-place cycle, from wherever the part is now to the other spot on the bench. */
function cycle(from: number): Step[] {
  const to = from > 225 ? 186 : 264;
  const step = (x: number, y: number, closed: boolean, seconds: number) => ({
    to: { x, y },
    closed,
    seconds,
  });
  return [
    step(from, 170, false, 1.1),
    step(from, 220, false, 1),
    step(from, 220, true, 0.7),
    step(from, 165, true, 0.8),
    step(to, 165, true, 1.1),
    step(to, 220, true, 1),
    step(to, 220, false, 0.6),
    step(to, 172, false, 0.8),
    step(228, 140, false, 1.8),
  ];
}

const RESUME_AFTER = 4000;

const arm: MotionModule = (el) => {
  const svg = el.querySelector('svg');
  const button = el.querySelector('button');
  if (!svg || !button) return;
  const q = (part: string) => el.querySelectorAll<SVGElement>(`[data-part="${part}"]`);
  const set = (part: string, attr: string, value: string) =>
    q(part).forEach((node) => node.setAttribute(attr, value));

  const pos = { x: 232, y: 182 };
  const vel = { x: 0, y: 0 };
  let target = { ...pos };
  const piece = { x: 262, y: WORK.bottom, fall: 0 };
  let closed = false;
  /** What the button's name says: only the user's own actions change it, never the idle loop. */
  let named = false;
  /** What the button offered when a press on it began, before focus could rename it. */
  let offered: boolean | null = null;
  /** Where the held part sits relative to the fingers; eases to nothing after a grab. */
  let slip = { x: 0, y: 0 };
  let press = { x: 0, y: 0, touch: false, dragging: false, moved: false };
  let holding = false;
  let gap = GAP.open;
  let lastInput = -Infinity;
  let steps: Step[] = [];
  let step = 0;
  let spent = 0;

  const rename = () => {
    named = closed;
    button.textContent = (named ? el.dataset.labelRelease : el.dataset.labelGrip) ?? '';
  };

  const draw = () => {
    const f = armFrame(pos);
    set('upper', 'transform', f.upper);
    set('fore', 'transform', f.fore);
    set('elbow', 'transform', f.elbow);
    set('wrist', 'transform', f.wrist);
    set('cable', 'd', f.cable);
    set('shoulder-arc', 'd', f.shoulderArc);
    set('elbow-arc', 'd', f.elbowArc);
    set('reference', 'd', f.reference);
    for (const [part, at] of [
      ['shoulder-label', f.shoulderLabel],
      ['elbow-label', f.elbowLabel],
    ] as const) {
      q(part).forEach((node) => {
        node.setAttribute('x', String(at.x));
        node.setAttribute('y', String(at.y));
        node.textContent = at.text;
      });
    }
    set('finger-left', 'transform', `translate(${n(-gap)} 0)`);
    set('finger-right', 'transform', `translate(${n(gap)} 0)`);
    set('piece', 'transform', `translate(${n(piece.x)} ${n(piece.y)})`);
    set('shadow', 'transform', `translate(${n(f.tool.x)} 0)`);
    el.dataset.holding = String(holding);
    el.dataset.grip = closed ? 'closed' : 'open';
  };

  const autoplay = (dt: number) => {
    if (step >= steps.length) {
      steps = cycle(piece.x);
      // Already carrying the part: go straight to putting it down.
      step = holding ? 3 : 0;
      spent = 0;
    }
    const current = steps[step];
    target = { ...current.to };
    closed = current.closed;
    spent += dt;
    if (spent >= current.seconds) {
      step += 1;
      spent = 0;
    }
  };

  const tick = (dt: number, now: number) => {
    // Nothing moves by itself under a keyboard user's hands. Focus left by a click or tap is not that.
    const keyboard = document.activeElement === button && button.matches(':focus-visible');
    if (!keyboard && now - lastInput > RESUME_AFTER) autoplay(dt);
    // A damped spring with a speed limit: the lag and settle of a servo.
    for (const axis of ['x', 'y'] as const) {
      vel[axis] += (70 * (target[axis] - pos[axis]) - 15.5 * vel[axis]) * dt;
      vel[axis] = clamp(vel[axis], -380, 380);
      pos[axis] += vel[axis] * dt;
    }
    // The jaws close only once the arm has arrived, so a tap on the part picks it up.
    const arrived = Math.hypot(target.x - pos.x, target.y - pos.y) < 5;
    let wanted = GAP.open;
    if (closed && (holding || arrived || gap < GAP.open - 1)) wanted = holding ? GAP.part : GAP.shut;
    gap += clamp(wanted - gap, -55 * dt, 55 * dt);
    if (!closed) holding = false;
    else if (!holding && gap <= GAP.part + 0.5 && gap > GAP.shut + 1) {
      const { tool } = armFrame(pos);
      slip = { x: piece.x - tool.x, y: piece.y - tool.y };
      holding = Math.hypot(slip.x, slip.y) < 15;
    }
    if (holding) {
      const { tool } = armFrame(pos);
      const keep = Math.max(0, 1 - dt * 14);
      slip = { x: slip.x * keep, y: slip.y * keep };
      piece.x = tool.x + slip.x;
      piece.y = tool.y + slip.y;
      piece.fall = 0;
    } else if (piece.y < WORK.bottom || piece.fall < 0) {
      piece.fall += 900 * dt;
      piece.y += piece.fall * dt;
      if (piece.y >= WORK.bottom) {
        piece.y = WORK.bottom;
        piece.fall = piece.fall > 90 ? -piece.fall * 0.22 : 0;
      }
    }
    draw();
  };

  let frame = 0;
  let previous = 0;
  let onScreen = false;
  const loop = (now: number) => {
    // A frame's timestamp can be earlier than the moment the loop was started.
    tick(Math.max(0, Math.min(0.032, (now - previous) / 1000)), now);
    previous = now;
    frame = requestAnimationFrame(loop);
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    if (!onScreen || document.hidden) return;
    previous = performance.now();
    frame = requestAnimationFrame(loop);
  };
  const io = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    sync();
  });
  io.observe(el);
  document.addEventListener('visibilitychange', sync);

  const takeOver = () => {
    if (performance.now() - lastInput > RESUME_AFTER) target = { ...pos };
    lastInput = performance.now();
    steps = [];
    step = 0;
    // The loop may have left the jaws otherwise than the name says.
    if (named !== closed) rename();
  };
  const aim = (x: number, y: number) => {
    target = { x: clamp(x, WORK.left, WORK.right), y: clamp(y, WORK.top, WORK.bottom) };
  };
  const point = (e: PointerEvent | MouseEvent) => {
    const matrix = svg.getScreenCTM();
    if (!matrix || button.contains(e.target as Node)) return;
    takeOver();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    aim(p.x, p.y);
  };
  const setJaws = (shut: boolean) => {
    takeOver();
    closed = shut;
    rename();
    draw();
  };
  // A press that ends without a click must not decide what a later one does.
  const withdraw = () => {
    offered = null;
  };
  const onDown = (e: PointerEvent) => {
    press = { x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', dragging: false, moved: false };
    // A finger coming down may be the start of a page scroll: wait to see where it goes.
    if (!press.touch) point(e);
  };
  // Measured where the finger lifts: a browser may move the click itself to the nearest target.
  const onUp = (e: PointerEvent) => {
    press.moved = Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8;
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') {
      // Only a sideways start is a drag of the arm; up and down belongs to the page.
      const across = Math.abs(e.clientX - press.x);
      press.dragging ||= across > 8 && across > Math.abs(e.clientY - press.y);
      if (!press.dragging) return;
    }
    point(e);
  };
  // "Close gripper" must close, even if the idle loop had already shut the jaws unannounced.
  const offer = () => {
    offered = !named;
  };
  const onClick = (e: MouseEvent) => {
    if (button.contains(e.target as Node)) {
      setJaws(offered ?? !named);
      offered = null;
      return;
    }
    // The end of a drag is not a tap. (detail is 0 for clicks made without a pointer.)
    if (e.detail && press.moved) return;
    point(e);
    // A tap on the drawing toggles the jaws as they are seen.
    setJaws(!closed);
  };
  const onKey = (e: KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) offer();
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-12, 0],
      ArrowRight: [12, 0],
      ArrowUp: [0, -12],
      ArrowDown: [0, 12],
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    takeOver();
    aim(target.x + move[0], target.y + move[1]);
  };
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('click', onClick);
  button.addEventListener('keydown', onKey);
  button.addEventListener('pointerdown', offer);
  button.addEventListener('pointercancel', withdraw);
  button.addEventListener('blur', withdraw);
  button.addEventListener('focus', takeOver);
  // Leaving the button starts the wait again.
  button.addEventListener('blur', takeOver);
  button.hidden = false;
  rename();
  draw();

  return () => {
    cancelAnimationFrame(frame);
    io.disconnect();
    document.removeEventListener('visibilitychange', sync);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('click', onClick);
    button.removeEventListener('keydown', onKey);
    button.removeEventListener('pointerdown', offer);
    button.removeEventListener('pointercancel', withdraw);
    button.removeEventListener('blur', withdraw);
    button.removeEventListener('focus', takeOver);
    button.removeEventListener('blur', takeOver);
    button.hidden = true;
  };
};

export default arm;
