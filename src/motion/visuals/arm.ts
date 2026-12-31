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

// Geometry of the drawing (Robotics.astro, viewBox 400 x 300), shared so its still pose matches.
export const SHOULDER = { x: 112, y: 168 };
export const L1 = 92;
export const L2 = 84;
/** The gripper hangs level: the gripping point is always this far below the wrist. */
const DROP = 30;
/** Where the gripping point may go. The bottom is the height of a part standing on the bench. */
const WORK = { left: 150, right: 300, top: 108, bottom: 220 };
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

  return {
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
      ...label(joint, 40, shoulder + elbow / 2),
      text: `${Math.round(Math.abs(deg(elbow)))}°`,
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
  let holding = false;
  let gap = GAP.open;
  let lastInput = -Infinity;
  let steps: Step[] = [];
  let step = 0;
  let spent = 0;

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
    set('shadow', 'transform', `translate(${n(pos.x)} 0)`);
    el.dataset.holding = String(holding);
    el.dataset.grip = closed ? 'closed' : 'open';
    const name = (closed ? el.dataset.labelRelease : el.dataset.labelGrip) ?? '';
    if (button.textContent !== name) button.textContent = name;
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
    if (now - lastInput > RESUME_AFTER) autoplay(dt);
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
      holding = Math.hypot(piece.x - pos.x, piece.y - pos.y) < 15;
    }
    if (holding) {
      const ease = Math.min(1, dt * 14);
      piece.x += (pos.x - piece.x) * ease;
      piece.y += (pos.y - piece.y) * ease;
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
    tick(Math.min(0.032, (now - previous) / 1000 || 0.016), now);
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
  const toggle = () => {
    takeOver();
    closed = !closed;
    draw();
  };
  const onClick = (e: MouseEvent) => {
    if (!button.contains(e.target as Node)) point(e);
    toggle();
  };
  const onKey = (e: KeyboardEvent) => {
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
  el.addEventListener('pointermove', point);
  el.addEventListener('pointerdown', point);
  el.addEventListener('click', onClick);
  button.addEventListener('keydown', onKey);
  button.addEventListener('focus', takeOver);
  button.hidden = false;
  draw();

  return () => {
    cancelAnimationFrame(frame);
    io.disconnect();
    document.removeEventListener('visibilitychange', sync);
    el.removeEventListener('pointermove', point);
    el.removeEventListener('pointerdown', point);
    el.removeEventListener('click', onClick);
    button.removeEventListener('keydown', onKey);
    button.removeEventListener('focus', takeOver);
    button.hidden = true;
  };
};

export default arm;
