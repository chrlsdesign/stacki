// Goal: the Animation tab reads what an animation is from its code, and gives it other choices in place: the same id, no
// trace of the old choice, and every value a person tuned or wrote kept. Method: each combination Stacki writes is read
// back; a spread of pairs of them is changed one into the other and compared with one added new; then tuned and
// hand-written scripts, whose exact code after a change is what matters.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANIMATION_TRIGGERS,
  effectsFor,
  partsFor,
  SCROLL_PLAYS,
  STAGGER_ORDERS,
  stepPartsFor,
  type AnimationChange,
  type AnimationDraft,
} from '#dist/shared/properties/animations/animationsContract.js';
import { withAnimation } from '#dist/electron/project/animations/animationScript.js';
import { withUpdate } from '#dist/electron/project/animations/animationUpdate.js';
import { elementAnimations } from '#dist/electron/project/animations/siteAnimations.js';
import { withStep, withSwap } from '#dist/electron/project/animations/timelineScript.js';

const name = 'src/scripts/animations/pages/index.js';
const element = { tag: 'h1', classes: ['title'], attributes: { 'data-animate': 'home-heading' } };
const NONE: ReadonlySet<string> = new Set();

const DRAFTS: readonly AnimationDraft[] = ANIMATION_TRIGGERS.flatMap((trigger) =>
  [undefined, ...partsFor(trigger)].flatMap((parts) =>
    effectsFor(trigger, parts).map((effect, index) => ({
      target: 'home-heading',
      id: 'Title',
      trigger,
      parts,
      effect,
      order: parts === undefined ? undefined : STAGGER_ORDERS[index % STAGGER_ORDERS.length],
      scroll: trigger === 'view' ? SCROLL_PLAYS[index % SCROLL_PLAYS.length] : undefined,
      container: trigger === 'view' && index % 2 === 0 ? '#list' : undefined,
    })),
  ),
);

function added(draft: AnimationDraft): string {
  const next = withAnimation(undefined, draft, NONE);
  assert.ok(next.ok);
  return next.value.source;
}

function listed(source: string) {
  const [animation] = elementAnimations([{ name, source }], element);
  assert.ok(animation?.recipe !== undefined, source);
  return { ...animation, recipe: animation.recipe };
}

type Choices = Partial<Omit<AnimationChange, 'index' | 'code'>>;

function changed(source: string, choices: Choices): ReturnType<typeof withUpdate> {
  const { index, code, parts, recipe } = listed(source);
  const same = {
    trigger: recipe.trigger,
    parts,
    effect: undefined,
    order: undefined,
    scroll: undefined,
    start: undefined,
    container: { kind: 'same' },
  } as const;
  return withUpdate({ name, source }, { ...same, ...choices, index, code });
}

function updated(source: string, choices: Choices): string {
  const next = changed(source, choices);
  assert.ok(next.ok, next.ok ? '' : `${next.error}\n${source}`);
  // Undo and redo are the two pieces of the answer swapped. An import the change needed stays, and does nothing.
  const { before, after } = next.value;
  const undone = withSwap({ name, source: next.value.source }, { from: after, to: before });
  assert.ok(undone.ok);
  assert.equal(undone.value.replace(/^import.*\n/, ''), source.replace(/^import.*\n/, ''));
  assert.deepEqual(withSwap({ name, source: undone.value }, { from: before, to: after }), { ok: true, value: next.value.source });
  return next.value.source;
}

// A script without its imports, with the properties of each call in one order.
function shape(source: string): string {
  const lines = source
    .replace(/^import.*\n/gm, '')
    .replace(/onScroll\(\{ (.*) \}\)/, (_call, inside: string) => `onScroll(${inside.split(', ').sort().join()})`);
  return lines.replace(/(?:^ +\S.*,\n)+/gm, (block) => block.split('\n').sort().join('\n'));
}

test('every animation Stacki writes reads back as the choices it was made with', () => {
  for (const { trigger, effect, parts, order, scroll, container } of DRAFTS) {
    const animation = listed(added({ target: 'home-heading', id: 'Title', trigger, effect, parts, order, scroll, container }));
    assert.equal(animation.parts, parts);
    assert.deepEqual(animation.recipe, { trigger, effect, order, scroll, container, start: undefined, shape: 'stacki' });
  }
});

test('one choice changed into another is what adding the other writes', () => {
  // Every draft once as the old one and once as the new one, never the same two next to each other.
  for (const [index, from] of DRAFTS.entries()) {
    const to = DRAFTS[(index * 37 + 11) % DRAFTS.length];
    assert.ok(to !== undefined);
    const container = to.container === undefined ? ({ kind: 'page' } as const) : ({ kind: 'element', selector: to.container } as const);
    const source = updated(added(from), { trigger: to.trigger, effect: to.effect, parts: to.parts, order: to.order, scroll: to.scroll, container });
    assert.equal(shape(source), shape(added(to)), `${JSON.stringify(from)} to ${JSON.stringify(to)}`);
  }
});

const SPLIT = added({ target: 'home-heading', id: 'Title', trigger: 'load', effect: 'slide-up', parts: 'chars', container: undefined });

test('split by characters becomes split by words, and tuned values stay', () => {
  const tuned = SPLIT.replace('duration: 800', 'duration: 1500').replace('from: 40', 'from: 64');
  const source = updated(tuned, { parts: 'words' });
  assert.ok(
    source.endsWith(`
{
  const text = splitText('[data-animate="home-heading"]', { words: true });
  animate(text.words, {
    id: 'Title',
    opacity: { from: 0, to: 1 },
    y: { from: 64, to: 0 },
    duration: 1500,
    ease: 'out(3)',
    delay: stagger(60),
  });
}
`),
    source,
  );
});

test('effects that share a property stay apart, also after their values are tuned', () => {
  const tuned = (choice: Pick<AnimationDraft, 'effect' | 'parts'>, from: string, to: string) => {
    const source = added({ target: 'home-heading', id: 'Title', trigger: 'load', container: undefined, ...choice });
    assert.ok(source.includes(from), source);
    return listed(source.replace(from, to)).recipe.effect;
  };
  assert.equal(tuned({ effect: 'unveil', parts: undefined }, 'inset(120%', 'inset(100%'), 'unveil');
  assert.equal(tuned({ effect: 'circle-in', parts: undefined }, 'circle(0% at 50% 50%)', 'circle(10% at 0% 100%)'), 'circle-in');
  assert.equal(tuned({ effect: 'gather-in', parts: 'chars' }, 'stagger([-80, 80])', 'stagger([-20, 20])'), 'gather-in');
  assert.equal(tuned({ effect: 'decode', parts: 'words' }, "chars: 'a-z0-9'", "chars: 'A-Z0-9'"), 'decode');
  assert.equal(tuned({ effect: 'drum-in', parts: 'words' }, 'rotateX: { from: 100', 'rotateX: { from: 80'), 'drum-in');
  assert.equal(tuned({ effect: 'drum-in', parts: 'words' }, "to: '50% 50% 0em'", "to: '50% 50% -0.8em'"), 'drum-in', 'as it was first written');
});

test('a tuned value that the new effect replaces stays in a comment, an untouched one goes', () => {
  const tuned = SPLIT.replace('duration: 800', 'duration: 1500').replace("ease: 'out(3)'", "ease: 'linear'");
  const source = updated(tuned, { effect: 'pop-in' });
  assert.match(
    source,
    /\n {4}scale: \{ from: 0\.6, to: 1 \},\n {4}\/\* duration: 1500 \*\/\n {4}duration: 600,\n {4}\/\* ease: 'linear' \*\/\n {4}ease: 'outBack',\n/,
  );
  assert.doesNotMatch(source, /\n\s*y:/);
  const moved = updated(SPLIT.replace('from: 40', 'from: 64'), { effect: 'zoom-in' });
  assert.match(moved, /\/\* y: \{ from: 64, to: 0 \}, \*\/\n/);
});

test('another order keeps the time between the parts', () => {
  const source = updated(SPLIT.replace('stagger(30)', 'stagger(45)'), { order: 'center' });
  assert.match(source, /\n {4}delay: stagger\(45, \{ from: 'center' \}\),\n/);
  assert.doesNotMatch(source, /\/\*/);
});

test('another scroll behaviour or container keeps where the animation starts', () => {
  const view = added({ target: 'home-heading', id: 'Title', trigger: 'view', effect: 'slide-up', parts: undefined, container: undefined });
  const tuned = view.replace("enter: 'end start'", "enter: '80% top'");
  assert.match(updated(tuned, { scroll: 'every' }), /onScroll\(\{ enter: '80% top', leave: 'start end', sync: 'restart none', repeat: true \}\)/);
  assert.match(updated(tuned, { container: { kind: 'element', selector: '#list' } }), /enter: '80% top',.*container: '#list' \}\)/);
  const inside = added({ target: 'home-heading', id: 'Title', trigger: 'view', effect: 'slide-up', parts: undefined, container: '#list' });
  assert.doesNotMatch(updated(inside, { container: { kind: 'page' } }), /container/);
});

test('an animation written by hand changes inside its parameters only', () => {
  const own = `import { animate } from 'animejs';

// Mine.
const box = animate('.title', { id: 'Box', rotate: 90, duration: 2000, loop: 3 });
box.then(() => console.log('done'));
`;
  const { recipe } = listed(own);
  assert.deepEqual(recipe, {
    trigger: 'load',
    effect: undefined,
    order: undefined,
    scroll: undefined,
    container: undefined,
    start: undefined,
    shape: 'custom',
  });
  const source = updated(own, { effect: 'slide-up', trigger: 'view' });
  assert.match(source, /^import \{ animate, onScroll \} from 'animejs';/);
  assert.ok(source.includes('/* rotate: 90, */'), source);
  assert.ok(source.includes('/* duration: 2000 */ duration: 800, loop: 3'), source);
  assert.ok(source.includes('// Mine.\nconst box = animate('), source);
  assert.ok(source.includes('y: { from: 40, to: 0 }'), source);
  for (const choices of [{ trigger: 'hover', effect: 'lift' }, { parts: 'words' }, { effect: 'mask-up' }] as const) {
    assert.deepEqual(changed(own, choices), { ok: false, error: 'script-code' });
  }
  const spread = own.replace('loop: 3', '...shared');
  assert.deepEqual(changed(spread, { effect: 'slide-up' }), { ok: false, error: 'script-code' });
});

test('a value the tab does not know stays custom until it is changed', () => {
  const extra = SPLIT.replace("ease: 'out(3)'", "ease: 'out(3)',\n    color: '#f00'");
  assert.equal(listed(extra).recipe.effect, undefined);
  const words = updated(extra, { parts: 'words' });
  assert.match(words, /color: '#f00'/);
  assert.match(words, /stagger\(60\)/);
  const swapped = updated(extra, { effect: 'fade-in' });
  assert.match(swapped, /\/\* color: '#f00', \*\//);
  const order = SPLIT.replace('stagger(30)', 'stagger(30, { from: 4 })');
  assert.equal(listed(order).recipe.order, undefined);
  assert.match(updated(order, { effect: 'fade-in' }), /stagger\(30, \{ from: 4 \}\)/);
});

test('a step of a timeline changes its effect, parts and start, and nothing around it', () => {
  const step = { target: 'home-text', trigger: 'load', effect: 'fade-in', parts: undefined, container: undefined, id: 'Lead' } as const;
  const first = withStep({ name, source: undefined }, { ...step, timeline: { kind: 'new', id: 'Intro' } }, NONE);
  assert.ok(first.ok);
  const timeline = { kind: 'existing', id: 'Intro', script: name, start: 'overlap' } as const;
  const second = withStep({ name, source: first.value.source }, { ...step, target: 'home-heading', id: 'Title', effect: 'slide-up', timeline }, NONE);
  assert.ok(second.ok);
  const { source } = second.value;
  assert.equal(listed(source).recipe.start, 'overlap');
  for (const parts of [undefined, ...stepPartsFor('load')]) {
    const next = updated(source, { parts, effect: 'zoom-in', start: 'with' });
    const { recipe, ...animation } = listed(next);
    assert.deepEqual([animation.parts, animation.timeline, animation.id, recipe.effect, recipe.start], [parts, 'Intro', 'Title', 'zoom-in', 'with']);
    assert.ok(next.includes(source.slice(source.indexOf('  const timeline'), source.indexOf("'home-heading'") - 30).slice(0, 80)));
    assert.match(next, /\n\s*timeline\.init\(\);\n\}\n$/);
  }
  assert.match(updated(source.replace("'<-=400'", "'<-=250'"), { effect: 'zoom-in' }), /'<-=250'\);/);
  assert.deepEqual(changed(source, { trigger: 'view' }), { ok: false, error: 'script-code' });
});

test('Windows line endings stay, and a script changed meanwhile is left alone', () => {
  const source = updated(SPLIT.replace(/\n/g, '\r\n'), { trigger: 'hover', effect: 'lift', parts: undefined });
  assert.doesNotMatch(source.replace(/\r\n/g, ''), /[\r\n]/);
  assert.match(source, /mouseenter/);
  const { index, code } = listed(SPLIT);
  const later = SPLIT.replace('from: 40', 'from: 41');
  const choices = {
    trigger: 'load',
    effect: 'fade-in',
    parts: 'chars',
    order: undefined,
    scroll: undefined,
    start: undefined,
    container: { kind: 'same' },
  } as const;
  assert.deepEqual(withUpdate({ name, source: later }, { ...choices, index, code }), { ok: false, error: 'changed' });
});

test('a shader effect is the same one however its settings were tuned', () => {
  const source = added({ target: 'home-heading', trigger: 'hover', effect: 'liquid', parts: undefined, container: undefined, id: 'Title' });
  const held = "'--liquid-size': { to: 0.25, ease: 'out(9999)' }";
  assert.ok(source.includes(held), source);
  // As the editor leaves it with its playhead at the end, at the start, and between the two.
  for (const tuned of [
    "'--liquid-size': { to: 0.5, ease: 'out(9999)' }",
    "'--liquid-size': { from: 0.5, to: 0.25, ease: 'out(9999)' }",
    "'--liquid-size': [{ to: 0.5, duration: 300 }, { to: 0.25, duration: 300 }]",
  ]) {
    const script = source.replace(held, tuned);
    assert.equal(listed(script).recipe.effect, 'liquid', tuned);
    const next = updated(script, { effect: 'lift' });
    assert.ok(next.includes(`/* ${tuned}`), next);
    assert.equal(next.match(/\/\*/g)?.length, 1, 'what nobody tuned leaves no comment');
  }
});
