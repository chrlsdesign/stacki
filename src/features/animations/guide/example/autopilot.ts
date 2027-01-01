// Plays an example by itself, over and over, as a short video would, until the person takes it over: their pointer is the
// pointer then, and their wheel the scroll. When the pointer leaves, it starts anew.
//
// What it does is what a visitor of the site would: it loads the page, scrolls it, points at the element or clicks it. The
// animation is not told anything, so what is seen is what its code does.
import type { GuideChoices } from '../guideEntries';

const WATCH_MS = 2600; // From the start of an entrance to the next: every one of them has ended, and has been seen.
const SCROLL_MS = 1800;
const RING_SCROLL_MS = 6000; // It passes by all of the way, and blurs when it is turned fast.
const REST_MS = 900;
const POINTER_MS = 700;

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const eased = (part: number): number => part * part * (3 - 2 * part);

interface Pilot {
  readonly flying: () => boolean;
}

export function startAutopilot(choices: GuideChoices, target: HTMLElement): void {
  let flying = true;
  const land = (event: Event): void => {
    if (event.isTrusted) {
      flying = false;
      document.documentElement.classList.add('taken-over');
    }
  };
  // A pointer that only passes over an entrance has nothing to take over.
  const takes = choices.trigger === 'hover' || choices.trigger === 'click' ? ['pointermove', 'pointerdown', 'keydown'] : ['wheel', 'pointerdown', 'keydown'];
  for (const name of takes) {
    addEventListener(name, land, { passive: true });
  }
  document.documentElement.addEventListener('pointerleave', () => {
    if (!flying) {
      location.reload();
    }
  });
  void fly(choices, target, { flying: () => flying });
}

async function fly(choices: GuideChoices, target: HTMLElement, pilot: Pilot): Promise<void> {
  const ms = choices.effect === 'ring' ? RING_SCROLL_MS : SCROLL_MS;
  switch (choices.trigger) {
    case 'load':
      await wait(WATCH_MS + (choices.effect === 'develop' || choices.timeline === 'new' ? REST_MS : 0));
      again(pilot);
      return;
    case 'view':
      await scrollTo('end', { ms, pilot });
      await wait(REST_MS);
      if (choices.scroll !== 'once') {
        await scrollTo('start', { ms, pilot });
      }
      again(pilot);
      return;
    case 'hover':
    case 'click':
      await point(choices.trigger, target, pilot);
      return;
    case 'loop':
      return; // It never stops as it is.
    default: {
      const exhaustive: never = choices.trigger;
      return exhaustive;
    }
  }
}

function again(pilot: Pilot): void {
  if (pilot.flying()) {
    location.reload();
  }
}

/** Calls `draw` with 0 to 1 over `ms`, once for each picture, for as long as nobody takes over. */
function over(ms: number, pilot: Pilot, draw: (part: number) => void): Promise<void> {
  return new Promise((done) => {
    const start = performance.now();
    const step = (now: number): void => {
      const part = Math.min(Math.max((now - start) / ms, 0), 1);
      if (pilot.flying()) {
        draw(eased(part));
      }
      if (part < 1 && pilot.flying()) {
        requestAnimationFrame(step);
      } else {
        done();
      }
    };
    requestAnimationFrame(step);
  });
}

function scrollTo(edge: 'start' | 'end', { ms, pilot }: { readonly ms: number; readonly pilot: Pilot }): Promise<void> {
  const page = document.documentElement;
  const room = page.scrollHeight - page.clientHeight;
  return over(ms, pilot, (part) => {
    page.scrollTop = room * (edge === 'end' ? part : 1 - part);
  });
}

// Drawn, because the person's own pointer is somewhere else.
async function point(trigger: 'hover' | 'click', target: HTMLElement, pilot: Pilot): Promise<void> {
  const cursor = document.createElement('div');
  cursor.className = 'cursor';
  document.body.append(cursor);
  const place = (x: number, y: number): void => {
    cursor.style.translate = `${x}px ${y}px`;
    dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
  };
  const outside = { x: innerWidth * 0.95, y: innerHeight * 0.95 };
  // As long as the page is shown: the guide takes its frame away with the page of the effect.
  while (pilot.flying()) {
    const { left, top, width, height } = target.getBoundingClientRect();
    const inside = { x: left + width * 0.5, y: top + height * 0.6 };
    const go = (from: typeof outside, to: typeof outside) => (part: number) => place(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part);
    await over(POINTER_MS, pilot, go(outside, inside));
    if (trigger === 'hover') {
      target.dispatchEvent(new MouseEvent('mouseenter'));
      // Around inside it: a liquid only moves while it is stirred.
      await over(POINTER_MS * 3, pilot, (part) => {
        const turn = part * Math.PI * 4;
        place(inside.x + Math.sin(turn) * width * 0.28, inside.y + (Math.cos(turn) - 1) * height * 0.2);
      });
      await over(POINTER_MS, pilot, go(inside, outside));
      target.dispatchEvent(new MouseEvent('mouseleave'));
    } else {
      for (let click = 0; click < 2 && pilot.flying(); click += 1) {
        cursor.classList.add('pressed');
        target.click();
        await wait(150);
        cursor.classList.remove('pressed');
        await wait(REST_MS);
      }
      await over(POINTER_MS, pilot, go(inside, outside));
    }
    await wait(REST_MS);
  }
  target.dispatchEvent(new MouseEvent('mouseleave'));
  cursor.remove();
}
