// Goal: the Animation tab always says what it is for, suggests an id nobody has to type, and sends the id a person did
// type. Method: mount the real panel in jsdom over a stubbed bridge that lists one animation, and use its fields.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/animation-panel');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'panel.cjs');
buildSync({
  stdin: { contents: "export { AnimationPanel } from './src/features/animations/AnimationPanel';", resolveDir: ROOT, loader: 'ts' },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  global[name] = name === 'window' ? dom.window : dom.window[name];
}
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { AnimationPanel } = require(output);

const SCRIPT = 'src/scripts/animations/pages/index.js';
const ELEMENT = { kind: 'element', nodeId: 'h', target: 'home-heading', newTarget: 'home-heading', script: SCRIPT, parts: ['words'], around: [] };
const LISTED = [{ id: 'Home heading slide up', target: 'home-heading', trigger: 'load' }];
const OWN = {
  script: SCRIPT,
  index: 0,
  id: 'Home heading slide up',
  code: '{}',
  selector: '[data-animate="home-heading"]',
  trigger: 'load',
  moves: ['opacity', 'y'],
  own: true,
};
const BY_HAND = { ...OWN, script: 'src/scripts/motion.js', id: undefined, selector: '.box', trigger: 'click', moves: ['rotate'], own: false };
const TAG = { tag: 'h1', classes: [], attributes: {} };

async function mount(subject, animations = []) {
  const calls = [];
  dom.window.avb = {
    listAnimations: async () => ({ ok: true, value: LISTED }),
    listElementAnimations: async () => ({ ok: true, value: animations }),
  };
  const record =
    (name, answer) =>
    async (...values) => {
      calls.push([name, ...values]);
      return answer;
    };
  const root = createRoot(document.getElementById('root'));
  const props = {
    projectPath: '/site',
    subject,
    title: 'h1',
    element: TAG,
    pathFor: () => undefined,
    revision: '0',
    onRefused: (message) => calls.push(['refused', message]),
  };
  const handlers = { onAdd: record('add', 'done'), onRemove: record('remove'), onRename: record('rename', 'done'), onName: record('name', 'done') };
  await act(async () => root.render(React.createElement(AnimationPanel, { ...props, ...handlers })));
  return { calls, inputs: () => [...document.querySelectorAll('input[type="text"]')], unmount: () => act(async () => root.unmount()) };
}

async function type(input, value) {
  const set = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
  await act(async () => {
    set.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

const press = (element) => act(async () => element.click());

test('with nothing to animate the tab says what to do', async () => {
  const nothing = await mount({ kind: 'none' });
  assert.match(document.body.textContent, /Select an element/);
  await nothing.unmount();
  const component = await mount({ kind: 'component' });
  assert.match(document.body.textContent, /Open this component/);
  await component.unmount();
});

test('the id is suggested, free, and left to Stacki unless the person types one', async () => {
  const panel = await mount(ELEMENT);
  const field = panel.inputs().at(-1);
  assert.equal(field.value, 'Home heading slide up 2', 'the first is taken by the listed animation');
  const add = document.querySelector('.animations-add');
  await press(add);
  assert.deepEqual(panel.calls.pop(), ['add', 'h', { trigger: 'load', effect: 'slide-up', parts: undefined, containerId: undefined, id: undefined }]);
  await type(field, ' Hero title ');
  await press(add);
  assert.deepEqual(panel.calls.pop(), ['add', 'h', { trigger: 'load', effect: 'slide-up', parts: undefined, containerId: undefined, id: 'Hero title' }]);
  assert.equal(field.value, 'Home heading slide up 2', 'the next one starts from a suggestion again');
  await panel.unmount();
});

test('a listed animation is renamed when its field is left, and not when nothing changed or it is emptied', async () => {
  const panel = await mount(ELEMENT, [OWN]);
  const [field] = panel.inputs();
  assert.equal(field.value, 'Home heading slide up');
  const leave = () => act(async () => field.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })));
  await leave();
  await type(field, '  ');
  await leave();
  assert.deepEqual(panel.calls, []);
  assert.equal(field.value, 'Home heading slide up');
  await type(field, 'Headline');
  await leave();
  assert.deepEqual(panel.calls, [['rename', SCRIPT, 'Home heading slide up', 'Headline']]);
  await panel.unmount();
});

test('an element with an animation is not asked for an id: the same time joins it, another time makes a new one', async () => {
  const panel = await mount(ELEMENT, [OWN, BY_HAND]);
  assert.equal(panel.inputs().length, 2, 'one for each animation, none in the form');
  const add = document.querySelector('.animations-add');
  assert.match(add.textContent, /Home heading slide up/);
  await press(add);
  assert.equal(panel.calls.pop()[2].id, 'Home heading slide up');
  await press(document.querySelector('[aria-label="Plays"]'));
  const hover = [...document.querySelectorAll('[role="option"]')].find((option) => option.textContent.includes('On hover'));
  await press(hover);
  assert.equal(add.textContent, 'Add animation');
  await press(add);
  assert.deepEqual(panel.calls.pop()[2], { trigger: 'hover', effect: 'grow', parts: undefined, containerId: undefined, id: undefined });
  await panel.unmount();
});

test('an animation written by hand says what it does and where it is, and can be given an id but not removed', async () => {
  const panel = await mount(ELEMENT, [BY_HAND]);
  const [field, asked] = panel.inputs();
  assert.equal(field.value, '');
  assert.ok(asked, 'without an id on any, the form asks for one');
  assert.match(document.body.textContent, /On click · rotate · motion\.js/);
  assert.equal(document.querySelectorAll('.animation-row button').length, 0);
  await type(field, 'Box');
  await act(async () => field.dispatchEvent(new dom.window.FocusEvent('focusout', { bubbles: true })));
  assert.deepEqual(panel.calls.pop(), ['name', { ...BY_HAND, parts: undefined }, 'Box']);
  await panel.unmount();
});
