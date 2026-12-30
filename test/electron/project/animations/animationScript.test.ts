// Goal: Stacki adds and removes an animation without touching anything else in a script, and never writes to one it
// cannot read. Method: every trigger and effect is written, read back, removed and put back; then scripts with other
// code, Windows line endings, other imports and broken code.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ANIMATION_TRIGGERS, effectsFor, type AnimationDraft } from '#dist/shared/properties/animations/animationsContract.js';
import { animationsIn, withAnimation, withCode, withoutAnimation } from '#dist/electron/project/animations/animationScript.js';

const NONE: ReadonlySet<string> = new Set();
const HEADING: AnimationDraft = { target: 'home-heading', trigger: 'load', effect: 'slide-up' };

function added(source: string | undefined, draft: AnimationDraft, taken = NONE) {
  const next = withAnimation(source, draft, taken);
  assert.ok(next.ok, 'the animation is added');
  return next.value;
}

function entries(source: string) {
  const read = animationsIn(source);
  assert.ok(read.ok, 'the script is read');
  return read.value;
}

test('every trigger and effect reads back, is taken out whole, and goes back as it was', () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const effect of effectsFor(trigger)) {
      const first = added(undefined, HEADING);
      const both = added(first.source, { target: 'home-text', trigger, effect }, new Set([first.id]));
      assert.deepEqual(entries(both.source).at(-1), { id: both.id, target: 'home-text', trigger });
      const removed = withoutAnimation(both.source, both.id);
      assert.ok(removed.ok);
      assert.deepEqual(entries(removed.value.source), entries(first.source));
      const restored = withCode(removed.value.source, removed.value.code);
      assert.ok(restored.ok);
      assert.equal(restored.value, both.source);
    }
  }
});

test('a hover or click animation leaves the property to one that plays on load', () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const effect of effectsFor(trigger)) {
      const waits = trigger === 'hover' || trigger === 'click';
      assert.equal(added(undefined, { target: 'home-text', trigger, effect }).source.includes("composition: 'none'"), waits, trigger);
    }
  }
});

test('names are titles, and one already used anywhere in the site is numbered', () => {
  assert.equal(added(undefined, HEADING).id, 'Home heading slide up');
  assert.equal(added(undefined, HEADING, new Set(['Home heading slide up'])).id, 'Home heading slide up 2');
});

test('an import is added to the one there, and only when it is missing', () => {
  const { source } = added("import { stagger } from 'animejs';\nstagger(1);\n", { ...HEADING, trigger: 'view' });
  assert.match(source, /^import \{ animate, onScroll, stagger \} from 'animejs';\nstagger\(1\);\n/);
  const again = added(source, HEADING, new Set(['Home heading slide up'])).source;
  assert.equal(again.match(/from 'animejs'/g)?.length, 1);
});

test("a person's own code, comments and Windows line endings stay", () => {
  const own = "import { animate } from 'animejs';\r\n\r\n// Mine.\r\nanimate('.logo', { id: 'Logo', x: 10 });\r\n";
  const { source, id } = added(own, HEADING);
  assert.ok(source.startsWith(own.trimEnd()));
  assert.equal(/(?<!\r)\n/.test(source), false);
  const removed = withoutAnimation(source, id);
  assert.ok(removed.ok);
  assert.equal(removed.value.source, own);
});

test('a script that cannot be read or changed safely is refused', () => {
  assert.deepEqual(withAnimation('const = ;', HEADING, NONE), { ok: false, error: 'script-code' });
  assert.deepEqual(withAnimation('function animate() {}', HEADING, NONE), { ok: false, error: 'script-code' });
  assert.deepEqual(withoutAnimation('', 'Gone'), { ok: false, error: 'missing' });
  const call = (id: string) => `animate('[data-animate="a"]', { id: '${id}', x: 1 });`;
  const grouped = `import { animate } from 'animejs';\nif (window) {\n  ${call('One')}\n  ${call('Two')}\n}\n`;
  assert.equal(entries(grouped).length, 2);
  assert.deepEqual(withoutAnimation(grouped, 'One'), { ok: false, error: 'script-code' });
});
