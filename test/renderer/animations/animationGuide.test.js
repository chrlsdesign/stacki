// Goal: the animation guide is a library with nothing missing. Every effect and every way to play one that the Animation
// tab offers has a page, the example on it is code Stacki writes, and each value of that code is explained or is known to
// be none to change; so adding an effect without its page fails here. And "Use these settings" fills in the Animation tab.
// Method: the guide's entries against the tab's own lists; the build's example scripts for every entry; then the real
// guide and the real panel, side by side in jsdom over a stubbed bridge.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const directory = repoPath('node_modules/.stacki-test/animation-guide');
fs.mkdirSync(directory, { recursive: true });
const output = path.join(directory, 'guide.cjs');
buildSync({
  stdin: {
    contents: `
      export { default as AnimationGuide } from './src/features/animations/guide/AnimationGuide';
      export { AnimationPanel } from './src/features/animations/AnimationPanel';
      export { setGuidePreset } from './src/features/animations/guide/guidePreset';
      export { receiveCanvasReply, setCanvasFrame } from './src/editor/canvasQuery';
      export * from './src/features/animations/guide/guideEntries';
      export * from './src/features/animations/guide/guideChanges';
      export * from './src/features/animations/guide/exampleMessage';
      export * from './shared/properties/animations/animationsContract';
      export { exampleScript, shownCode, valuesOf } from './scripts/build/animationExamples.mts';
    `,
    resolveDir: ROOT,
    loader: 'ts',
  },
  outfile: output,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  define: { 'import.meta.url': JSON.stringify(pathToFileURL(repoPath('scripts/build/animationExamples.mts')).href) },
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client', 'typescript'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

const dom = new JSDOM('<div id="guide"></div><div id="panel"></div>', { url: 'http://localhost', pretendToBeVisual: true });
for (const name of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  global[name] = name === 'window' ? dom.window : dom.window[name];
}
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const guide = require(output);

test('every effect has one page, and so has each way to play, to split and to scroll', () => {
  const offered = new Set();
  for (const trigger of guide.ANIMATION_TRIGGERS) {
    for (const parts of [undefined, ...guide.partsFor(trigger)]) {
      guide.effectsFor(trigger, parts).forEach((effect) => offered.add(effect));
    }
  }
  const pagesOf = (shows, choice) => guide.GUIDE_ENTRIES.filter((entry) => entry.shows === shows).map((entry) => entry.choices[choice]);
  assert.deepEqual(pagesOf('effect', 'effect').sort(), [...offered].sort());
  assert.deepEqual(pagesOf('trigger', 'trigger'), [...guide.ANIMATION_TRIGGERS]);
  assert.deepEqual(pagesOf('parts', 'parts'), [...guide.ANIMATION_PARTS]);
  assert.deepEqual(pagesOf('scroll', 'scroll'), [...guide.SCROLL_PLAYS]);
  assert.equal(new Set(guide.GUIDE_ENTRIES.map(({ id }) => id)).size, guide.GUIDE_ENTRIES.length);
});

test('every example is code Stacki writes, of an effect the tab offers, with each of its values explained', () => {
  for (const entry of guide.GUIDE_ENTRIES) {
    const { trigger, effect, parts } = entry.choices;
    assert.ok(guide.effectsFor(trigger, parts).includes(effect), `${entry.id}: the tab offers this`);
    const code = guide.shownCode(guide.exampleScript(entry));
    assert.match(code, /data-animate="example"/, entry.id);
    const values = guide.valuesOf(code);
    assert.ok(values.length > 1, entry.id);
    for (const { name } of values) {
      assert.ok(Object.hasOwn(guide.CHANGE_TEXTS, name) || guide.FIXED_NAMES.has(name), `${entry.id}: say what ${name} changes in guideChanges.ts`);
    }
  }
});

test('a value reads as a person would say it', () => {
  const code = "animate('x', {\n  y: { from: 40, to: 0 },\n  '--ring-bend': { to: 0.35, ease: 'out(9999)' },\n  ease: 'out(3)',\n});";
  assert.deepEqual(guide.valuesOf(code), [
    { name: 'y', value: '40 → 0' },
    { name: '--ring-bend', value: '0.35' },
    { name: 'ease', value: 'out(3)' },
  ]);
});

test('only an example’s own message is read as one', () => {
  const example = { id: 'torn', code: 'x', values: [{ name: 'ease', value: 'linear' }] };
  assert.deepEqual(guide.exampleCodeIn(guide.exampleMessage(example)), example);
  for (const other of [undefined, 7, 'torn', { type: 'avb:select' }]) {
    assert.equal(guide.exampleCodeIn(other), undefined);
  }
  assert.throws(() => guide.exampleCodeIn({ ...guide.exampleMessage(example), code: 1 }));
});

const SUBJECT = {
  kind: 'element',
  nodeId: 'h',
  target: undefined,
  newTarget: 'home-heading',
  script: 'src/scripts/animations/pages/index.js',
  scripts: [],
  file: 'src/pages/index.astro',
  parts: ['lines', 'words', 'chars'],
  images: 'none',
  around: [],
};

test('the settings of a page fill in the Animation tab, or it says what to select instead', async () => {
  const added = [];
  dom.window.avb = {
    onPageMaybeChanged: () => () => undefined,
    listAnimations: async () => ({ ok: true, value: [] }),
    listElementAnimations: async () => ({ ok: true, value: [] }),
    listTimelines: async () => ({ ok: true, value: [] }),
  };
  const guideRoot = createRoot(document.getElementById('guide'));
  const panelRoot = createRoot(document.getElementById('panel'));
  const panel = document.getElementById('panel');
  let shown = 0;
  await act(async () => {
    guideRoot.render(React.createElement(guide.AnimationGuide, { onUse: () => (shown += 1) }));
    panelRoot.render(
      React.createElement(guide.AnimationPanel, {
        projectPath: '/site',
        subject: SUBJECT,
        title: 'h1',
        element: { tag: 'h1', classes: [], attributes: {} },
        pathFor: () => undefined,
        revision: '0',
        onAdd: async (nodeId, choice) => {
          added.push([nodeId, choice]);
          return 'done';
        },
      }),
    );
  });
  const press = async (root, name) => {
    const button = [...document.querySelectorAll(`${root} button`)].find((each) => each.textContent === name || each.getAttribute('aria-label') === name);
    assert.ok(button, `${root} has a button “${name}”`);
    await act(async () => button.click());
  };

  const shownIn = () => document.querySelector('.guide-window');
  const list = () => document.querySelector('#guide .panel-body');
  await press('#guide', 'Morphing blob');
  assert.match(shownIn().querySelector('iframe').getAttribute('src'), /#morph$/);
  const [listed, windowed] = [list(), shownIn()];
  listed.scrollTop = 240;
  await act(async () => listed.dispatchEvent(new dom.window.Event('scroll')));
  await press('#guide', 'Draw together');
  assert.equal(list(), listed, 'the list stays as it is beside the window');
  assert.equal(shownIn(), windowed, 'one window shows whichever was clicked last');
  assert.match(shownIn().querySelector('iframe').getAttribute('src'), /#gather-in$/);
  assert.match(shownIn().textContent, /Setup.*A heading or a paragraph.*Text by characters/);
  assert.equal(document.querySelector('#guide [aria-current="true"]').textContent, 'Draw together');
  await act(async () => shownIn().dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  assert.equal(shownIn() ?? undefined, undefined, 'Escape closes it');
  await press('#guide', 'Draw together');
  assert.equal(shownIn().querySelector('.guide-page').tabIndex, -1, 'a click on its text leaves the focus in it, so it hears Escape');
  // A frame keeps its keys to itself, so the example says so.
  const escaped = (source) => act(async () => dom.window.dispatchEvent(new dom.window.MessageEvent('message', { data: guide.escapeMessage(), source })));
  await escaped(dom.window);
  assert.ok(shownIn(), 'only its own example closes it');
  await escaped(shownIn().querySelector('iframe').contentWindow);
  assert.equal(shownIn() ?? undefined, undefined, 'Escape in the example closes it too');
  await press('#guide', 'Draw together');
  await press('.guide-window', 'Use these settings');
  assert.equal(shownIn() ?? undefined, undefined, 'it is out of the way of selecting an element');
  assert.equal(shown, 1);
  assert.match(panel.textContent, /From the guide: Draw together/);
  await press('#panel', 'Add animation');
  const [[nodeId, choice]] = added;
  assert.equal(nodeId, 'h');
  assert.deepEqual([choice.trigger, choice.effect, choice.parts, choice.order], ['load', 'gather-in', 'chars', 'first']);
  assert.doesNotMatch(panel.textContent, /From the guide/, 'an added one is done with');

  await act(async () => guideRoot.render(undefined));
  await act(async () => guideRoot.render(React.createElement(guide.AnimationGuide, { onUse: () => (shown += 1) })));
  assert.equal(list().scrollTop, 240, 'the guide opens again at the place it was left');
  await press('#guide', '3D ring of images');
  await press('.guide-window', 'Use these settings');
  assert.match(panel.textContent, /The div around the images/, 'a heading has no images to put in a ring');
  assert.doesNotMatch(panel.textContent, /Add animation/);
  await press('#panel', 'Clear the settings from the guide');
  assert.match(panel.textContent, /Add animation/);
  await act(async () => {
    guideRoot.unmount();
    panelRoot.unmount();
  });
});

// Method: a stand-in canvas says which of the two selectors a component's element answers to, as the real frame does.
test('an effect that draws images asks for what holds them, and a component is judged by what is on the canvas', async () => {
  const ring = guide.GUIDE_ENTRIES.find(({ id }) => id === 'ring');
  const liquid = guide.GUIDE_ENTRIES.find(({ id }) => id === 'liquid');
  const fits = async (entry, images, seen) => {
    const frame = {
      postMessage: ({ type, id }) => {
        if (type === 'avb:query' && seen !== undefined) {
          const identity = { tag: 'div', id: undefined, classes: [], attributes: {} };
          const matched = { img: seen === 'image', ':has(img)': seen === 'holder' };
          queueMicrotask(() =>
            guide.receiveCanvasReply({ type: 'avb:answer', id, found: true, ready: true, identity, matched, computed: {}, computedProps: {} }),
          );
        }
      },
    };
    guide.setCanvasFrame(frame);
    guide.setGuidePreset(entry);
    const root = createRoot(document.getElementById('panel'));
    await act(async () => {
      root.render(
        React.createElement(guide.AnimationPanel, { projectPath: '/site', subject: { ...SUBJECT, images }, title: 'x', pathFor: () => '0', revision: '0' }),
      );
    });
    const has = /Add animation/.test(document.getElementById('panel').textContent);
    await act(async () => root.unmount());
    guide.setCanvasFrame(undefined);
    guide.setGuidePreset(undefined);
    return has;
  };
  assert.deepEqual([await fits(liquid, 'none'), await fits(liquid, 'one'), await fits(liquid, 'group')], [false, true, true]);
  assert.deepEqual([await fits(ring, 'none'), await fits(ring, 'one'), await fits(ring, 'group')], [false, false, true]);
  // A component that draws no image, one that is an image, and one with images in it.
  const component = async (entry) => [await fits(entry, 'unknown', 'text'), await fits(entry, 'unknown', 'image'), await fits(entry, 'unknown', 'holder')];
  assert.deepEqual(await component(liquid), [false, true, true]);
  assert.deepEqual(await component(ring), [false, false, true]);
  assert.equal(await fits(liquid, 'unknown'), true, 'nothing is ruled out while the canvas does not answer');
});

test('a component that keeps its attributes to itself says how to use the effect on it all the same', async () => {
  const root = createRoot(document.getElementById('panel'));
  const draw = (preset) =>
    act(async () => {
      guide.setGuidePreset(preset);
      root.render(React.createElement(guide.AnimationPanel, { projectPath: '/site', subject: { kind: 'component' }, pathFor: () => undefined, revision: '0' }));
    });
  await draw(guide.GUIDE_ENTRIES.find(({ id }) => id === 'liquid'));
  assert.match(document.getElementById('panel').textContent, /From the guide: Liquid image.*Put it in a div and select the div/);
  await draw(undefined);
  assert.match(document.getElementById('panel').textContent, /Open this component/);
  await act(async () => root.unmount());
});
