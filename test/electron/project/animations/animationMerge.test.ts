// Goal: adding to an animation by its id changes that animation alone, keeps what it replaces in a comment, and never
// touches one that is another element's or plays at another time, whoever wrote the script. Method: hand-written scripts
// of many shapes through the pure merge, each result put back again; then selectors against one element.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANIMATION_PARTS,
  ANIMATION_TRIGGERS,
  effectsFor,
  type AnimatedElement,
  type AnimationAddition,
} from '#dist/shared/properties/animations/animationsContract.js';
import { idUses, mergeAnimation, withParameters } from '#dist/electron/project/animations/animationMerge.js';
import { withAnimation } from '#dist/electron/project/animations/animationScript.js';
import { elementMatches } from '#dist/electron/project/animations/elementSelector.js';

const BOX: AnimatedElement = { tag: 'div', classes: ['box', 'tall'], attributes: { id: 'hero', 'data-animate': 'home-div', class: 'box tall' } };
const SLIDE: AnimationAddition = { id: 'test Box', trigger: 'load', effect: 'slide-up', parts: undefined, element: BOX };

function merged(source: string, addition: AnimationAddition = SLIDE, name = 'src/scripts/motion.js') {
  const result = mergeAnimation({ name, source }, addition);
  assert.ok(result.ok, `merged, not ${result.ok ? '' : result.error}`);
  const { before, after } = result.value;
  const undone = withParameters({ name, source: result.value.source }, { id: addition.id, from: after, to: before });
  assert.deepEqual(undone, { ok: true, value: source }, 'undo puts the script back as it was');
  return result.value.source;
}

function refused(source: string, addition: AnimationAddition = SLIDE): string {
  const result = mergeAnimation({ name: 'src/scripts/motion.js', source }, addition);
  return result.ok ? 'merged' : result.error;
}

test('new properties go in, and one already there is commented out above its new value', () => {
  const source = `import { animate } from 'animejs';

// Mine.
animate('.box', {
  id: "test Box",
  rotate: 90, // a quarter turn
  duration: 1500
});
other();
`;
  assert.equal(
    merged(source),
    `import { animate } from 'animejs';

// Mine.
animate('.box', {
  id: "test Box",
  rotate: 90, // a quarter turn
  /* duration: 1500 */
  duration: 800,
  opacity: { from: 0, to: 1 },
  y: { from: 40, to: 0 },
  ease: 'out(3)',
});
other();
`,
  );
});

test('one written on a single line stays on it', () => {
  assert.equal(
    merged("animate('.box', { id: 'test Box', duration: 1500 })"),
    "animate('.box', { id: 'test Box', /* duration: 1500 */ duration: 800, opacity: { from: 0, to: 1 }, y: { from: 40, to: 0 }, ease: 'out(3)' })",
  );
});

test('the other name of the same movement is replaced, and the same value is left as it is written', () => {
  const next = merged(`animate('.box', {\n  id: 'test Box',\n  'translateY': [ -20, 0 ],\n  opacity: { from: 0,\n    to: 1, },\n  ease: "out(3)",\n});\n`);
  assert.match(next, /\n {2}\/\* 'translateY': \[ -20, 0 \] \*\/\n {2}y: \{ from: 40, to: 0 \},\n/);
  assert.equal(next.match(/opacity/g)?.length, 1);
  assert.equal(next.match(/ease/g)?.length, 1);
});

test('adding again and again keeps one comment for each old value, in a script that still parses', () => {
  const effects = ['slide-up', 'slide-down', 'fade-in', 'zoom-in'] as const;
  let source = "animate('.box', { id: 'test Box', y: { from: 5 /* a bit */, to: 0 }, duration: 1500 });\n";
  let length = 0;
  for (let round = 0; round < 6; round += 1) {
    for (const effect of effects) {
      const result = mergeAnimation({ name: 'a.js', source }, { ...SLIDE, effect });
      source = result.ok ? result.value.source : source;
      assert.equal(idUses({ name: 'a.js', source }, 'test Box'), 1);
    }
    if (round === 2) {
      length = source.length;
    }
  }
  assert.equal(source.length, length, 'going back and forth does not grow the script');
  assert.equal(refused(source, { ...SLIDE, effect: 'zoom-in' }), 'id-same');
});

test('an effect with a pace of its own brings it along, and its keyframes stay one value', () => {
  const kept = "const nod = animate('.box', { id: 'test Box', autoplay: false, x: [{ to: 3 }, { to: 0 }], ease: 'linear' });";
  const next = merged(`${kept}\nbox.addEventListener('click', () => nod.play());\n`, { ...SLIDE, trigger: 'click', effect: 'shake' });
  assert.ok(next.includes('/* x: [{ to: 3 }, { to: 0 }] */ x: [{ from: 0, to: -6 }, { to: 6 }, { to: -4 }, { to: 0 }]'), next);
  assert.ok(next.includes("/* ease: 'linear' */ ease: 'inOut(2)'"), next);
  assert.ok(next.includes('duration: 400'), next);
  const popped = merged("animate('.box', { id: 'test Box', opacity: 1 });\n", { ...SLIDE, effect: 'pop-in' });
  assert.ok(popped.includes("ease: 'outBack'"), popped);
});

test('an old value with a comment or several lines in it is still commented out whole', () => {
  const next = merged(`animate('.box', {\r\n  id: 'test Box',\r\n  y: {\r\n    from: 5, /* a bit */\r\n    to: 0,\r\n  },\r\n});\r\n`);
  assert.ok(next.includes('  // y: {\r\n//     from: 5, /* a bit */\r\n//     to: 0,\r\n//   }\r\n  y: { from: 40, to: 0 },\r\n'), next);
  assert.equal(/(?<!\r)\n/.test(next), false);
});

test("Stacki's own animations of every trigger take every effect of that trigger", () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const effect of effectsFor(trigger)) {
      const [first = effect] = effectsFor(trigger);
      const own = withAnimation(undefined, { target: 'home-div', trigger, effect: first, parts: undefined, container: undefined, id: 'test Box' }, new Set());
      assert.ok(own.ok);
      const addition = { ...SLIDE, trigger, effect };
      if (first === effect) {
        assert.equal(refused(own.value.source, addition), 'id-same');
      } else {
        merged(own.value.source, addition);
      }
      for (const other of ANIMATION_TRIGGERS.filter((candidate) => candidate !== trigger)) {
        assert.equal(refused(own.value.source, { ...addition, trigger: other }), 'id-trigger');
      }
      assert.equal(refused(own.value.source, { ...addition, effect: 'mask-up' }), 'id-code', 'its mask is not in the animation');
    }
  }
});

test("another element's animation is refused, however its element is named", () => {
  const call = (targets: string, before = '') => `${before}animate(${targets}, { id: 'test Box', x: 1 });`;
  for (const own of ["'.box'", "document.querySelector('#hero')", "utils.$('.box.tall')", "'.other, .box'"]) {
    merged(call(own));
  }
  merged(call('box', "const box = document.querySelectorAll('.box');\n"));
  merged(call('box', "const box: string = '.box';\n"), SLIDE, 'src/scripts/motion.ts');
  assert.equal(refused(call("'.card'")), 'id-element');
  assert.equal(refused(call('card', "const card = '.card';\n")), 'id-element');
  for (const unknown of ['boxes()', 'box', "[a, '.box']"]) {
    assert.equal(refused(call(unknown)), 'id-code', unknown);
  }
});

test('when a hand-written animation plays is read from its listeners', () => {
  const kept = (event: string) =>
    `const move = animate('.box', { id: 'test Box', x: 1, autoplay: false });\nbutton.addEventListener('${event}', () => move.play());`;
  merged(kept('pointerenter'), { ...SLIDE, trigger: 'hover', effect: 'lift' });
  merged(kept('click'), { ...SLIDE, trigger: 'click', effect: 'lift' });
  assert.equal(refused(kept('click')), 'id-trigger');
  assert.equal(refused(kept('keydown')), 'id-code');
  const made = (event: string) => `node.addEventListener('${event}', () => { animate('.box', { id: 'test Box', x: 1 }); });`;
  merged(made('click'), { ...SLIDE, trigger: 'click', effect: 'grow' });
  merged(made('astro:page-load'));
  merged("animate('.box', { id: 'test Box', x: 1, autoplay: onScroll({ sync: true }) });", { ...SLIDE, trigger: 'view' });
});

test('an id that is not one plain animation is refused', () => {
  assert.equal(refused("createTimeline({ id: 'test Box' });"), 'id-code');
  assert.equal(refused("timeline.add('.box', { id: 'test Box', x: 1 });"), 'id-code');
  assert.equal(refused("animate('.box', { id: 'test Box', x: 1 });\nanimate('.box', { id: 'test Box', y: 1 });"), 'id-code');
  assert.equal(refused("animate('.box', { id: 'test Box', duration: 1, ...shared });"), 'id-code');
  assert.equal(refused("animate('.box', { id: 'test Box' "), 'id-code');
  assert.equal(idUses({ name: 'a.js', source: "// animate('.box', { id: 'test Box' });" }, 'test Box'), 0, 'code in a comment is no animation');
});

test('an effect joins split text or children only when it is for those same parts', () => {
  for (const parts of ANIMATION_PARTS) {
    const draft = { target: 'home-div', trigger: 'load', effect: 'fade-in', parts, container: undefined, id: 'test Box' } as const;
    const own = withAnimation(undefined, draft, new Set());
    assert.ok(own.ok);
    const next = merged(own.value.source, { ...SLIDE, parts });
    assert.match(next, /delay: stagger\(\d+\)/, 'its stagger stays');
    assert.equal(refused(own.value.source), 'id-element', parts);
  }
});

test('undo is refused once the animation has changed', () => {
  const source = "animate('.box', { id: 'test Box', x: 1 });";
  const change = { id: 'test Box', from: "{ id: 'test Box', x: 2 }", to: "{ id: 'test Box' }" };
  assert.deepEqual(withParameters({ name: 'a.js', source }, change), { ok: false, error: 'changed' });
  assert.deepEqual(withParameters({ name: 'a.js', source: '' }, change), { ok: false, error: 'missing' });
  const broken = { ...change, from: "{ id: 'test Box', x: 1 }", to: '{ id: ' };
  assert.deepEqual(withParameters({ name: 'a.js', source }, broken), { ok: false, error: 'script-code' });
});

test('a selector is judged by the part that names the element itself', () => {
  for (const own of [
    'div',
    'DIV.box',
    '*',
    '.page > .box',
    '.page .box:first-child',
    'section,.box',
    '[data-animate="home-div"]',
    '[id]',
    "[class='box tall']",
  ]) {
    assert.equal(elementMatches(own, BOX), true, own);
  }
  for (const other of ['p', '.box .card', '.box.wide', '#other', '[data-animate="home-text"]', '[title]', '.box > p']) {
    assert.equal(elementMatches(other, BOX), false, other);
  }
  for (const unread of ['', '.box >', '.box$', ',']) {
    assert.notEqual(elementMatches(unread, BOX), true, unread);
  }
  assert.equal(elementMatches('h1', { ...BOX, tag: undefined }), true, "a component's own tag is not known");
});
