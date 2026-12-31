// Goal: the Animation tab finds every animation an element has, also one written by hand, says what it does, and can give
// or change its id without touching anything else. Method: hand-written scripts of many shapes through the pure reader.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { AnimatedElement } from '#dist/shared/properties/animations/animationsContract.js';
import { withParameters } from '#dist/electron/project/animations/animationMerge.js';
import { withAnimation } from '#dist/electron/project/animations/animationScript.js';
import { elementAnimations, withAnimationId, withFirstId } from '#dist/electron/project/animations/siteAnimations.js';

const NONE: ReadonlySet<string> = new Set();
const BOX: AnimatedElement = { tag: 'div', classes: ['motion-box'], attributes: { id: 'hero', 'data-animate': 'home-div' } };
const name = 'src/scripts/motion.js';
const found = (source: string) => elementAnimations([{ name, source }], BOX);

test('a hand-written animation is listed with its id, when it plays and what it changes', () => {
  const [one, ...others] = found(
    "animate('.card', { id: 'Card', x: 1 });\nanimate('.motion-box', {\n  id: 'test Box',\n  translateY: 20,\n  rotate: 90,\n  duration: 900,\n  loop: true,\n  onComplete: done,\n});",
  );
  assert.deepEqual(others, []);
  assert.ok(one);
  const { code, ...rest } = one;
  assert.ok(code.startsWith("{\n  id: 'test Box'"));
  assert.deepEqual(rest, {
    script: name,
    index: 1,
    id: 'test Box',
    selector: '.motion-box',
    parts: undefined,
    trigger: 'loop',
    moves: ['y', 'rotate'],
    timeline: undefined,
    own: false,
    recipe: { trigger: 'loop', effect: undefined, order: undefined, scroll: undefined, container: undefined, start: undefined, shape: 'custom' },
  });
});

test('split text is found through the constant or the effect that holds it', () => {
  const parts = (source: string) => found(source).map((animation) => animation.parts);
  assert.deepEqual(parts("const words = splitText('.motion-box', { words: true });\nanimate(words.words, { x: 1 });"), ['words']);
  assert.deepEqual(parts("splitText(document.querySelector('#hero')).addEffect((self) => animate(self.lines, { x: 1 }));"), ['lines']);
  assert.deepEqual(parts("const text = splitText('.motion-box');\ntext.addEffect(({ chars }) => animate(chars, { x: 1 }));"), [], 'not known, so not listed');
  assert.deepEqual(parts("{ const t = splitText('.a'); animate(t.chars, {}); }\n{ const t = splitText('.motion-box'); animate(t.chars, {}); }"), ['chars']);
  assert.deepEqual(parts("animate('.motion-box > *', { x: 1 });"), ['children']);
});

test('what cannot be read lists nothing, and what starts elsewhere says so', () => {
  assert.deepEqual(found("animate('.motion-box', {"), []);
  assert.deepEqual(found("animate(boxes(), { x: 1 }); animate('.motion-box', parameters);"), []);
  assert.equal(found("const move = animate('.motion-box', { x: 1, autoplay: false });")[0]?.trigger, undefined);
});

test("only the tab's own animation can be taken out there", () => {
  const draft = { target: 'home-div', trigger: 'load', effect: 'fade-in', parts: 'chars', container: undefined, id: undefined } as const;
  const made = withAnimation(undefined, draft, NONE);
  assert.ok(made.ok);
  const own = elementAnimations([{ name: 'src/scripts/animations/pages/index.js', source: made.value.source }], BOX);
  assert.deepEqual(
    own.map((animation) => [animation.id, animation.own]),
    [['Home div chars fade in', true]],
  );
  assert.equal(found(made.value.source)[0]?.own, false);
});

test('an animation without an id gets one, and undo takes it back', () => {
  const sources = [
    "animate('.motion-box', { x: 1 });",
    "animate('.motion-box', {\r\n  x: 1,\r\n  y: 2,\r\n});\r\n",
    "animate('.motion-box', {});",
    "animate('.motion-box', { x: {\n  to: 1 } });",
  ];
  for (const source of sources) {
    const [listed] = found(source);
    assert.ok(listed);
    assert.equal(listed.id, undefined);
    const naming = { index: listed.index, code: listed.code, id: "Box's" };
    const named = withFirstId({ name, source }, naming, NONE);
    assert.ok(named.ok);
    assert.equal(found(named.value.source)[0]?.id, "Box's");
    assert.equal(/(?<!\r)\n/.test(named.value.source), /(?<!\r)\n/.test(source));
    const undone = withParameters({ name, source: named.value.source }, { id: "Box's", from: named.value.after, to: named.value.before });
    assert.deepEqual(undone, { ok: true, value: source });
    assert.deepEqual(withFirstId({ name, source }, { ...naming, code: '{}  ' }, NONE), { ok: false, error: 'changed' });
    assert.deepEqual(withFirstId({ name, source }, naming, new Set(["Box's"])), { ok: false, error: 'id-taken' });
  }
  const computed = "animate('.motion-box', { id: label, x: 1 });";
  assert.deepEqual(withFirstId({ name, source: computed }, { index: 0, code: '{ id: label, x: 1 }', id: 'A' }, NONE), { ok: false, error: 'id-code' });
});

test('a hand-written id is renamed wherever it is, and refused when two things have it', () => {
  const source = "createTimeline({ id: 'Intro' });\nanimate('.motion-box', { id: 'test Box', x: 1 });";
  const renamed = withAnimationId({ name, source }, { id: 'test Box', next: 'Box' }, new Set(['Intro', 'test Box']));
  assert.deepEqual(renamed, { ok: true, value: source.replace('test Box', 'Box') });
  const written = 'animate(".motion-box", { id: "test Box", x: 1 });';
  const other = withAnimationId({ name, source: written }, { id: 'test Box', next: "Box's" }, NONE);
  assert.ok(other.ok);
  assert.deepEqual(withAnimationId({ name, source: other.value }, { id: "Box's", next: 'test Box' }, NONE), { ok: true, value: written });
  const twice = `${source}\n${source}`;
  assert.deepEqual(withAnimationId({ name, source: twice }, { id: 'test Box', next: 'Box' }, NONE), { ok: false, error: 'id-code' });
});
