// Goal: the Animation tab offers an animation only where one can work, and finds the names and the script a page
// already has. Method: small page trees through the module's own functions.
const assert = require('node:assert/strict');
const test = require('node:test');
const loadRenderer = require('../../helpers/rendererModule.js');

const { animatedElement, animationNoun, animationPlace, animationSubject, animationTargets } = loadRenderer('src/features/animations/animationPage.ts');
// The folder above, spelled apart: a site's own relative import is not a path into this repository.
const UP = '..';
const PAGE = 'src/pages/index.astro';
const SCRIPT = 'src/scripts/animations/pages/index.js';
const element = (id, name, props = {}, children = []) => ({ id, kind: 'element', name, props, children });
const named = (value) => ({ 'data-animate': { type: 'string', value } });
const script = (inner) => ({ id: 's', kind: 'raw', name: 'script', props: {}, inner });

test('an element can be animated; the page itself, code and other files cannot', () => {
  const heading = element('h', 'h1');
  assert.deepEqual(animationSubject(heading, [heading], PAGE), {
    kind: 'element',
    nodeId: 'h',
    target: undefined,
    newTarget: 'home-heading',
    script: SCRIPT,
    scripts: [SCRIPT],
    file: PAGE,
    parts: [],
    images: 'none',
    around: [],
  });
  assert.equal(animationSubject(element('h', 'h1', named('home-heading')), [], PAGE).target, 'home-heading');
  assert.equal(animationSubject(element('b', 'body'), [], PAGE).kind, 'none');
  assert.equal(animationSubject(element('h', 'h1', { 'data-animate': { type: 'expression', value: 'name' } }), [], PAGE).kind, 'none');
  assert.equal(animationSubject(element('h', 'h1', named('not "plain"')), [], PAGE).kind, 'none');
  assert.equal(animationSubject(heading, [heading], 'src/content/post.md').kind, 'none');
  assert.equal(animationSubject(undefined, [], PAGE).kind, 'none');
});

test('a component is animated where it is used when it takes HTML attributes, and opened when it does not', () => {
  const hero = { id: 'c', kind: 'component', name: 'Hero', props: {} };
  assert.equal(animationSubject(hero, [], PAGE, {}).kind, 'component');
  assert.equal(animationSubject(hero, [], PAGE).kind, 'component');
  assert.equal(animationSubject(hero, [], PAGE, { extendsTag: 'div' }).kind, 'element');
  // Lumos's Img: the type of its props is put together from others, but it hands on the rest of what it is given.
  assert.equal(animationSubject(hero, [], PAGE, { hasRest: true }).kind, 'element');
  assert.equal(animationSubject(hero, [], PAGE, { hasRest: false }).kind, 'component');
  assert.equal(animationSubject({ ...hero, name: 'Fragment' }, [], PAGE, { extendsTag: 'div' }).kind, 'none');
});

test('the script the page already loads is used, wherever its tag is', () => {
  const moved = [element('m', 'main', {}, [script(`\n  import '${UP}/scripts/animations/old.js';\n`)])];
  assert.deepEqual(animationPlace(moved, PAGE), { script: 'src/scripts/animations/old.js', tag: 'present' });
  assert.deepEqual(animationPlace([script('run();')], PAGE), { script: SCRIPT, tag: 'missing' });
});

test('names are collected from the whole tree', () => {
  const tree = [element('m', 'main', named('a'), [element('d', 'div', {}, [element('p', 'p', named('b'))])])];
  assert.deepEqual([...animationTargets(tree)].sort(), ['a', 'b']);
  assert.deepEqual(['h3', 'p', 'a', 'section', 'Img'].map(animationNoun), ['heading', 'text', 'link', 'section', 'image']);
});

test('an element is described by what is written on it and the classes it has on the canvas', () => {
  const box = element('b', 'div', {
    class: { type: 'string', value: 'box  tall' },
    id: { type: 'string', value: 'hero' },
    hidden: { type: 'expression', value: 'x' },
  });
  assert.deepEqual(animatedElement(box, ['box', 'box_wrap']), {
    tag: 'div',
    classes: ['box', 'tall', 'box_wrap'],
    attributes: { class: 'box  tall', id: 'hero' },
  });
  const heading = { id: 'c', kind: 'component', name: 'Heading', props: { tag: { type: 'string', value: 'h1' } } };
  assert.equal(animatedElement(heading, []).tag, 'h1');
  assert.equal(animatedElement({ ...heading, props: {} }, []).tag, undefined);
});

test('the text of an element can be split, its children taken one by one, and what is around it scroll', () => {
  const text = { id: 't', kind: 'text', props: {}, text: 'Hi' };
  const heading = element('h', 'h1', {}, [text]);
  const image = element('i', 'img');
  const list = element('l', 'ul', { class: { type: 'string', value: 'list tall' } }, [heading, image]);
  const page = [element('b', 'body', {}, [element('m', 'main', { id: { type: 'string', value: 'top' } }, [list])])];
  const parts = (node) => animationSubject(node, page, PAGE).parts;
  assert.deepEqual(parts(heading), ['lines', 'words', 'chars']);
  assert.deepEqual(parts(list), ['children', 'lines', 'words', 'chars']);
  assert.deepEqual(parts(image), []);
  // Only what is or holds an image can have it drawn by a shader.
  const images = (node) => animationSubject(node, page, PAGE, { extendsTag: 'div' }).images;
  assert.deepEqual([heading, image, list].map(images), ['none', 'one', 'one']);
  const card = { id: 'c', kind: 'component', name: 'Card', props: {} };
  assert.equal(images(card), 'unknown', 'what a component holds is not known here');
  assert.equal(images(element('d', 'div', {}, [card, image])), 'unknown');
  assert.equal(images({ ...card, name: 'Image', astroAsset: true }), 'one', 'Astro’s own image is one');
  assert.equal(images(element('d', 'div', {}, [card, image, element('j', 'img')])), 'group');
  const loop = { id: 'r', kind: 'map', props: {}, children: [image] };
  assert.equal(images(element('d', 'div', {}, [loop])), 'group', 'one written in a loop is several on the page');
  assert.deepEqual(animationSubject(heading, page, PAGE).around, [
    { nodeId: 'l', label: 'ul.list', selector: undefined },
    { nodeId: 'm', label: 'main', selector: '#top' },
  ]);
});

test("a file's timelines are looked for in its own script and in the others it loads", () => {
  const loads = script([`${UP}/scripts/motion.js`, 'animejs', `${UP}/lib/other.js`].map((path) => `\n  import '${path}';`).join(''));
  const heading = { ...script(''), id: 'h', kind: 'element', name: 'h1' };
  assert.deepEqual(animationSubject(heading, [heading, loads], PAGE, undefined).scripts, [SCRIPT, 'src/scripts/motion.js']);
});
