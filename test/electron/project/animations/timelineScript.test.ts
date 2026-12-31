// Goal: a step goes into the timeline it was meant for, after the steps already there, in a script Stacki or a person
// wrote; it comes out again leaving the script as it was; and a timeline that cannot take one is left alone. Method: real
// scripts through the pure functions, each change undone by its own answer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ANIMATION_TRIGGERS, effectsFor, STEP_STARTS, stepPartsFor, type TimelineStep } from '#dist/shared/properties/animations/animationsContract.js';
import { elementAnimations } from '#dist/electron/project/animations/siteAnimations.js';
import { timelinesIn, withoutStep, withStep, withSwap } from '#dist/electron/project/animations/timelineScript.js';

const name = 'src/scripts/animations/pages/index.js';
const NONE: ReadonlySet<string> = new Set();
const FIRST: TimelineStep = {
  target: 'home-heading',
  trigger: 'load',
  effect: 'slide-up',
  parts: undefined,
  container: undefined,
  id: 'Title',
  timeline: { kind: 'new', id: 'Intro' },
};
const NEXT: TimelineStep = { ...FIRST, target: 'home-text', id: 'Lead', timeline: { kind: 'existing', id: 'Intro', script: name, start: 'after' } };

function stepped(source: string | undefined, step: TimelineStep, taken = NONE) {
  const next = withStep({ name, source }, step, taken);
  assert.ok(next.ok, next.ok ? '' : next.error);
  return next.value;
}

test('steps are written in the order they are added, each with where it starts', () => {
  let { source } = stepped(undefined, FIRST);
  for (const start of STEP_STARTS) {
    source = stepped(source, { ...NEXT, id: start, timeline: { kind: 'existing', id: 'Intro', script: name, start } }).source;
  }
  assert.deepEqual(timelinesIn({ name, source }), [{ id: 'Intro', script: name, trigger: 'load' }]);
  const order = [...source.matchAll(/id: '(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual(order, ['Intro', 'Title', 'after', 'overlap', 'with']);
  const ends = [...source.matchAll(/\n {2}\}(.*)\);/g)].map((match) => match[1]);
  assert.deepEqual(ends, ['', '', ", '<-=400'", ", '<<'"]);
  assert.match(source, /'<<'\);\n {2}timeline\.init\(\);\n\}\n$/);
});

test('each trigger and part reads back as a step of the timeline', () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const parts of [undefined, ...stepPartsFor(trigger)]) {
      const container = trigger === 'view' ? '#list' : undefined;
      const { source } = stepped(undefined, { ...FIRST, trigger, parts, container, effect: effectsFor(trigger)[1] ?? 'fade' });
      assert.deepEqual(timelinesIn({ name, source }), [{ id: 'Intro', script: name, trigger }]);
      const element = { tag: 'h1', classes: [], attributes: { 'data-animate': 'home-heading' } };
      const [step] = elementAnimations([{ name, source }], element);
      assert.deepEqual([step?.id, step?.timeline, step?.trigger, step?.parts, step?.own], ['Title', 'Intro', trigger, parts, true]);
    }
  }
});

test('undo and redo swap exactly what a step changed', () => {
  const eol = "import { animate } from 'animejs';\r\n\r\nanimate('.a', { x: 1 });\r\n";
  for (const before of [stepped(undefined, FIRST).source, stepped(eol, FIRST).source]) {
    const added = stepped(before, NEXT, new Set(['Intro', 'Title']));
    assert.deepEqual(withSwap({ name, source: added.source }, { from: added.after, to: added.before }), { ok: true, value: before });
    const removed = withoutStep({ name, source: added.source }, 'Lead');
    assert.ok(removed.ok);
    assert.equal(removed.value.source, before);
    assert.deepEqual(withSwap({ name, source: before }, { from: removed.value.after, to: removed.value.before }), { ok: true, value: added.source });
  }
});

test('a timeline goes with its last step, and comes back whole', () => {
  const { source, after } = stepped(undefined, FIRST);
  const removed = withoutStep({ name, source }, 'Title');
  assert.ok(removed.ok);
  assert.equal(removed.value.source.includes('createTimeline('), false);
  assert.deepEqual(removed.value.before, after);
  assert.deepEqual(withSwap({ name, source: removed.value.source }, { from: '', to: after }), { ok: true, value: source });
});

test('a timeline written by hand takes a step after its own, before what starts it', () => {
  const own =
    "import { createTimeline } from 'animejs';\nconst intro = createTimeline({ id: 'Intro', loop: true });\nintro.add('.a', { x: 1 }).add('.b', { x: 2 });\nintro.label('End');\nintro.init();\n";
  const { source } = stepped(own, NEXT);
  assert.match(source, /intro\.label\('End'\);\nintro\.add\('\[data-animate="home-text"\]', \{\n {2}id: 'Lead',\n[^]*\}\);\nintro\.init\(\);\n$/);
  const played = "const menu = createTimeline({ id: 'Intro', autoplay: false });\nbutton.addEventListener('click', () => menu.play());\n";
  assert.deepEqual(timelinesIn({ name, source: played }), [{ id: 'Intro', script: name, trigger: 'click' }]);
});

test('what cannot take a step says why, and nothing is written', () => {
  const refused = (source: string, step: TimelineStep, taken = NONE) => {
    const next = withStep({ name, source }, step, taken);
    return next.ok ? 'added' : next.error;
  };
  assert.equal(refused("createTimeline({ id: 'Intro' }).add('.a', { x: 1 });", NEXT), 'id-code', 'no constant holds it');
  assert.deepEqual(timelinesIn({ name, source: "createTimeline({ id: 'Intro' }).add('.a', { x: 1 });" }), []);
  assert.equal(refused("const a = createTimeline({ id: 'Other' });", NEXT), 'id-code');
  assert.equal(refused("const a = createTimeline({ id: 'Intro', autoplay: onScroll() });", NEXT), 'id-trigger');
  assert.equal(refused('', FIRST, new Set(['Intro'])), 'id-taken');
  assert.equal(refused('', { ...FIRST, id: 'Intro' }), 'id-taken');
  assert.equal(refused('const = ;', FIRST), 'script-code');
  const chained = "const a = createTimeline({ id: 'Intro' });\na.add('.a', { id: 'One', x: 1 }).add('.b', { id: 'Two', x: 1 });";
  assert.deepEqual(withoutStep({ name, source: chained }, 'Two'), { ok: false, error: 'script-code' });
  assert.deepEqual(withSwap({ name, source: 'a();\na();\n' }, { from: 'a();', to: '' }), { ok: false, error: 'changed' });
  assert.deepEqual(withSwap({ name, source: 'a();\n' }, { from: 'a();', to: 'const = ;' }), { ok: false, error: 'script-code' });
});
