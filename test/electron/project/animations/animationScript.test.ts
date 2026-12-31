// Goal: Stacki adds and removes an animation without touching anything else in a script, and never writes to one it
// cannot read. Method: every trigger and effect is written, read back, removed and put back; then scripts with other
// code, Windows line endings, other imports and broken code.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ANIMATION_TRIGGERS, effectsFor, partsFor, type AnimationDraft } from '#dist/shared/properties/animations/animationsContract.js';
import { animationsIn, withAnimation, withCode, withoutAnimation } from '#dist/electron/project/animations/animationScript.js';
import { elementAnimations, withAnimationId } from '#dist/electron/project/animations/siteAnimations.js';

const NONE: ReadonlySet<string> = new Set();
const HEADING: AnimationDraft = { target: 'home-heading', trigger: 'load', effect: 'slide-up', parts: undefined, container: undefined, id: undefined };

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
      const both = added(first.source, { target: 'home-text', trigger, effect, parts: undefined, container: undefined, id: undefined }, new Set([first.id]));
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

test('a hover, click or looping animation leaves the property to one that plays on load', () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const effect of effectsFor(trigger)) {
      const waits = trigger !== 'load' && trigger !== 'view';
      assert.equal(
        added(undefined, { target: 'home-text', trigger, effect, parts: undefined, container: undefined, id: undefined }).source.includes(
          "composition: 'none'",
        ),
        waits,
        trigger,
      );
    }
  }
});

test('names are titles, and one already used anywhere in the site is numbered', () => {
  assert.equal(added(undefined, HEADING).id, 'Home heading slide up');
  assert.equal(added(undefined, HEADING, new Set(['Home heading slide up'])).id, 'Home heading slide up 2');
});

test('an id the person typed is written as they typed it, and one in use is refused', () => {
  const typed = "Hero's \\ title";
  const { source, id } = added(undefined, { ...HEADING, id: typed });
  assert.equal(id, typed);
  assert.equal(entries(source)[0]?.id, typed);
  assert.deepEqual(withAnimation(source, { ...HEADING, id: typed }, new Set([typed])), { ok: false, error: 'id-taken' });
});

test('split text and children read back, are taken out whole, and stagger; a container is named', () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const parts of partsFor(trigger)) {
      const container = trigger === 'view' ? '#list' : undefined;
      const draft: AnimationDraft = { target: 'home-text', trigger, effect: effectsFor(trigger)[0] ?? 'fade', parts, container, id: undefined };
      const { source, id } = added(undefined, draft);
      assert.deepEqual(entries(source), [{ id, target: 'home-text', trigger }]);
      assert.match(source, /import \{ animate, engine, (?:onScroll, )?(?:splitText, )?stagger \} from 'animejs'/);
      assert.equal(source.includes("container: '#list'"), trigger === 'view');
      const removed = withoutAnimation(source, id);
      assert.ok(removed.ok);
      assert.equal(removed.value.source.includes('splitText('), false, 'the split goes with its animation');
      const restored = withCode(removed.value.source, removed.value.code);
      assert.deepEqual(restored, { ok: true, value: source });
    }
  }
});

test('a new id changes the id alone, and changing it back restores the script', () => {
  const first = added(undefined, HEADING);
  const both = added(
    first.source,
    { target: 'home-text', trigger: 'hover', effect: 'lift', parts: undefined, container: undefined, id: 'Lift' },
    new Set([first.id]),
  );
  const renamed = withAnimationId({ name: 'a.js', source: both.source }, { id: 'Lift', next: "Card's lift" }, new Set([first.id, 'Lift']));
  assert.ok(renamed.ok);
  assert.equal(renamed.value, both.source.replace("'Lift'", "'Card\\'s lift'"));
  const back = withAnimationId({ name: 'a.js', source: renamed.value }, { id: "Card's lift", next: 'Lift' }, new Set([first.id, "Card's lift"]));
  assert.deepEqual(back, { ok: true, value: both.source });
  assert.deepEqual(withAnimationId({ name: 'a.js', source: both.source }, { id: 'Lift', next: first.id }, new Set([first.id, 'Lift'])), {
    ok: false,
    error: 'id-taken',
  });
  assert.deepEqual(withAnimationId({ name: 'a.js', source: both.source }, { id: 'Gone', next: 'New' }, NONE), { ok: false, error: 'missing' });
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

test('order, scroll behaviour, masks and loops are written as the editor can change them, and read back', () => {
  const plain = { target: 'home-text', container: undefined, id: 'Text' } as const;
  const code = (draft: Omit<AnimationDraft, keyof typeof plain>) => {
    const made = withAnimation(undefined, { ...plain, ...draft }, new Set());
    assert.ok(made.ok);
    const element = { tag: 'p', classes: [], attributes: { 'data-animate': 'home-text' } };
    const [read] = elementAnimations([{ name: 'src/scripts/animations/a.js', source: made.value.source }], element);
    assert.deepEqual([read?.trigger, read?.parts, read?.own], [draft.trigger, draft.parts, true]);
    const removed = withoutAnimation(made.value.source, 'Text');
    assert.ok(removed.ok);
    assert.equal(removed.value.source.includes("id: 'Text'"), false);
    return made.value.source;
  };
  assert.match(code({ trigger: 'load', effect: 'fade-in', parts: 'words', order: 'center' }), /delay: stagger\(60, \{ from: 'center' \}\)/);
  assert.match(code({ trigger: 'view', effect: 'fade-in', parts: undefined, scroll: 'every' }), /sync: 'restart none', repeat: true/);
  assert.match(code({ trigger: 'view', effect: 'fade-in', parts: 'lines', scroll: 'follow' }), /leave: 'min\+=50% center', sync: true/);
  for (const parts of ['lines', 'words', 'chars'] as const) {
    assert.match(code({ trigger: 'load', effect: 'mask-up', parts }), new RegExp(`\\{ ${parts}: '<span style="clip-path: inset`));
  }
  assert.match(code({ trigger: 'load', effect: 'scatter-in', parts: 'chars' }), /import \{ animate, engine, random, splitText, stagger \}/);
  const float = code({ trigger: 'loop', effect: 'float', parts: undefined });
  assert.match(float, /if \(!matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\) \{\n {2}animate\(/);
  assert.match(float, /loop: true,\n {4}alternate: true/);
  assert.equal(code({ trigger: 'loop', effect: 'turn', parts: 'chars' }).includes('alternate'), false, 'a turn goes on, not back');
});
