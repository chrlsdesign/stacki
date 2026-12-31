// Goal: the page and the script always agree. A page finds its script again from the import Stacki wrote, names are safe
// in a selector and never repeat, and nothing outside the animations folder can be asked for over IPC.
// Method: round trips over page paths of every shape, then good and bad values through each parser.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANIMATION_TRIGGERS,
  animationImport,
  animationScriptFor,
  animationScriptIn,
  containerSelector,
  effectsFor,
  isAnimationTarget,
  newTarget,
  parseAnimationAddition,
  parseAnimationDraft,
  parseAnimationEntries,
  parseAnimationId,
  parseAnimationMerge,
  parseAnimationRemoved,
  parseAnimationResult,
  parseAnimationScriptPath,
  parseSiteScriptPath,
} from '#dist/shared/properties/animations/animationsContract.js';

// The folder above, spelled apart: a site's own relative import is not a path into this repository.
const UP = '..';

test('a page finds its script again from the import written in it', () => {
  const pages = ['src/pages/index.astro', 'src/pages/blog/[slug].astro', 'src/pages/[...rest].astro', 'src/components/Hero.astro', "src/pages/it's.astro"];
  for (const page of pages) {
    const script = animationScriptFor(page);
    assert.equal(parseAnimationScriptPath(script), script, page);
    assert.equal(animationScriptIn(animationImport(page, script), page), script, page);
  }
  assert.equal(animationScriptFor('src/pages/index.astro'), 'src/scripts/animations/pages/index.js');
  assert.equal(
    animationImport('src/pages/blog/a.astro', 'src/scripts/animations/pages/blog/a.js').trim(),
    `import '${UP}/${UP}/scripts/animations/pages/blog/a.js';`,
  );
});

test('other scripts are not taken for an animation script', () => {
  for (const inner of [`import '${UP}/scripts/home.js';`, `import '${UP}/scripts/animations/a.js'; run();`, "import 'animejs';", 'const a = 1;', '']) {
    assert.equal(animationScriptIn(inner, 'src/pages/index.astro'), undefined, inner);
  }
});

test('an element gets a plain name nothing else has', () => {
  assert.equal(newTarget('src/pages/index.astro', 'heading', new Set()), 'home-heading');
  assert.equal(newTarget('src/pages/index.astro', 'heading', new Set(['home-heading', 'home-heading-2'])), 'home-heading-3');
  assert.equal(newTarget('src/pages/blog/index.astro', 'div', new Set()), 'blog-div');
  assert.equal(newTarget('src/components/HeroBanner.astro', 'image', new Set()), 'hero-banner-image');
  assert.equal(newTarget('src/pages/日本.astro', 'my-tag', new Set()), 'my-tag');
  assert.equal(isAnimationTarget('x"] *'), false);
});

test('a script path outside the animations folder is refused', () => {
  for (const file of [
    'src/scripts/home.js',
    ['src/scripts/animations', '..', 'home.js'].join('/'),
    '/src/scripts/animations/a.js',
    'src/scripts/animations/a.ts',
    '',
    7,
  ]) {
    assert.throws(() => parseAnimationScriptPath(file), String(file));
  }
});

test('a draft has an effect of its own trigger and a plain target', () => {
  for (const trigger of ANIMATION_TRIGGERS) {
    for (const effect of effectsFor(trigger)) {
      const draft = { target: 'home-text', trigger, effect, parts: undefined, container: undefined, order: undefined, scroll: undefined, id: undefined };
      assert.deepEqual(parseAnimationDraft(draft), draft);
    }
  }
  assert.throws(() => parseAnimationDraft({ target: 'home-text', trigger: 'load', effect: 'grow' }), /Animation effect/);
  assert.throws(() => parseAnimationDraft({ target: 'home-text', trigger: 'scroll', effect: 'fade-in' }), /Animation trigger/);
  assert.throws(() => parseAnimationDraft({ target: "a'] b", trigger: 'load', effect: 'fade-in' }), /Animation target/);
});

test('a typed id is words on one line, without the spaces around them', () => {
  assert.equal(parseAnimationId("  Hero's title "), "Hero's title");
  for (const id of ['', '   ', 'two\nlines', 'a\u2028b', 7, undefined]) {
    assert.throws(() => parseAnimationId(id), String(id));
  }
  assert.equal(parseAnimationDraft({ target: 'home-text', trigger: 'load', effect: 'fade-in', id: ' Mine ' }).id, 'Mine');
  assert.throws(() => parseAnimationDraft({ target: 'home-text', trigger: 'load', effect: 'fade-in', id: '' }), /Animation id/);
});

test('a reply is read as a value or a named problem, never anything else', () => {
  const entry = { id: 'Home heading fade in', target: 'home-heading', trigger: 'load' };
  assert.deepEqual(parseAnimationResult({ ok: true, value: [entry] }, parseAnimationEntries), { ok: true, value: [entry] });
  assert.deepEqual(parseAnimationResult({ ok: false, error: 'no-package' }, parseAnimationRemoved), { ok: false, error: 'no-package' });
  assert.throws(() => parseAnimationResult({ ok: false, error: 'other' }, parseAnimationRemoved), /Animation problem/);
  assert.throws(() => parseAnimationResult({ ok: true, value: {} }, parseAnimationRemoved));
  assert.throws(() => parseAnimationResult(undefined, parseAnimationRemoved));
});

test('parts and a container are taken only where they can work, and a container only as one element', () => {
  const draft = {
    target: 'home-text',
    trigger: 'view',
    effect: 'fade-in',
    parts: 'lines',
    container: '#list',
    order: 'center',
    scroll: 'every',
    id: undefined,
  };
  assert.deepEqual(parseAnimationDraft(draft), draft);
  assert.equal(parseAnimationDraft({ ...draft, container: '[data-animate="home-list"]' }).container, '[data-animate="home-list"]');
  for (const container of ['.list', "#a'] b", '#', '[data-animate="A b"]', 'body']) {
    assert.throws(() => parseAnimationDraft({ ...draft, container }), /Animation container/, container);
  }
  assert.throws(() => parseAnimationDraft({ ...draft, trigger: 'load' }), /only for scrolling/);
  assert.throws(() => parseAnimationDraft({ ...draft, order: 'middle' }), /Animation option/);
  assert.throws(() => parseAnimationDraft({ ...draft, scroll: true }), /Animation option/);
  assert.equal(parseAnimationDraft({ ...draft, effect: 'mask-up' }).effect, 'mask-up');
  assert.throws(() => parseAnimationDraft({ ...draft, parts: 'children', effect: 'mask-up' }), /Animation effect/);
  // Decoding writes a part's text anew, which would drop a link inside a line or a child.
  assert.equal(parseAnimationDraft({ ...draft, parts: 'chars', effect: 'decode' }).effect, 'decode');
  for (const parts of [undefined, 'children', 'lines']) {
    assert.throws(() => parseAnimationDraft({ ...draft, parts, effect: 'decode' }), /Animation effect/);
  }
  assert.throws(() => parseAnimationDraft({ ...draft, parts: undefined, effect: 'scatter-in' }), /Animation effect/);
  assert.throws(() => parseAnimationDraft({ ...draft, parts: 'letters' }), /Animation parts/);
  assert.throws(() => parseAnimationDraft({ ...draft, trigger: 'hover', effect: 'lift', container: undefined }), /Animation parts/);
  assert.equal(containerSelector({ id: 'list', target: 'home-list' }), '#list');
  assert.equal(containerSelector({ id: '1st', target: 'home-list' }), '[data-animate="home-list"]');
});

test('an addition and its answer are read whole, and only for a script of the site', () => {
  const element = { tag: undefined, classes: ['box'], attributes: { id: 'hero' } };
  const addition = { id: 'test Box', trigger: 'load', effect: 'fade-in', parts: 'words', element };
  assert.deepEqual(parseAnimationAddition(addition), addition);
  assert.throws(() => parseAnimationAddition({ ...addition, effect: 'grow' }), /Animation effect/);
  assert.throws(() => parseAnimationAddition({ ...addition, element: { ...element, classes: [1] } }));
  assert.throws(() => parseAnimationAddition({ ...addition, element: { ...element, attributes: { id: 1 } } }));
  const merge = { kind: 'merged', script: 'src/scripts/motion.js', before: '{}', after: '{ x: 1 }' };
  assert.deepEqual(parseAnimationMerge(merge), merge);
  assert.deepEqual(parseAnimationMerge({ kind: 'unused' }), { kind: 'unused' });
  assert.throws(() => parseAnimationMerge({ kind: 'other' }), /Animation merge/);
  for (const file of ['src/pages/a.js', ['src/scripts', '..', 'a.js'].join('/'), 'src/scripts/a.css', '/src/scripts/a.js']) {
    assert.throws(() => parseSiteScriptPath(file), file);
  }
});
