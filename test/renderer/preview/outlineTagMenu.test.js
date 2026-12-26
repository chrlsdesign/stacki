// Goal: clicking the selected element's name tag on the canvas lists the elements around it, outermost first and named
// without a dot, and picking one selects it. The page itself is never offered, nothing is offered where there is no
// parent, and hovered elements' tags stay plain labels that let the pointer through.
// Method: the real breadcrumb-to-parents function on plain values, then the real PreviewOverlays mounted with React in
// jsdom and driven with DOM clicks and keys. jsdom has no layout: where the stack opens is covered by the pure
// placement tests in test/renderer/ui/menuModel.test.js.
const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');
const { waitFor } = require('../../helpers/waitFor.js');

const directory = repoPath('node_modules/.stacki-test/outline-tag-menu');
fs.mkdirSync(directory, { recursive: true });
const bundle = path.join(directory, 'overlays.cjs');
buildSync({
  stdin: {
    contents:
      "export { PreviewOverlays } from './src/features/preview/PreviewOverlays';" +
      "export { outlineParentsOf } from './src/app/model/outlineParents';" +
      "export { setCanvasFrame } from './src/editor/canvasQuery';",
    resolveDir: repoPath('.'),
    loader: 'ts',
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
});

const dom = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true });
require('../../helpers/popupDom').installPopupDOM(dom.window);
global.window = dom.window;
global.document = dom.window.document;
global.navigator = dom.window.navigator;
global.Node = dom.window.Node;
global.Element = dom.window.Element;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { createRoot } = require('react-dom/client');
const { act } = require('react');
const { PreviewOverlays, outlineParentsOf, setCanvasFrame } = require(bundle);

const info = (label, extra = {}) => ({
  label,
  kind: 'element',
  tag: 'div',
  astroAsset: false,
  dynamicTag: false,
  nodeKind: 'element',
  childCount: 1,
  isLayout: false,
  bound: false,
  ...extra,
});
const NODES = {
  layout: { path: '0', info: info('BaseLayout', { kind: 'component', nodeKind: 'component', isLayout: true }) },
  outer: { path: '0.0', info: info('.outer') },
  inner: { path: '0.0.0', info: info('.inner') },
  title: { path: '0.0.0.0', info: info('.title') },
};
const CRUMBS = [{ id: undefined, label: 'Home' }, ...Object.entries(NODES).map(([id, node]) => ({ id, label: node.info.label }))];
const pathFor = (id) => NODES[id]?.path;
const overlayInfo = (nodePath) => Object.values(NODES).find((node) => node.path === nodePath)?.info;
const parentsOf = (crumbs, pseudoSelected = false) => outlineParentsOf({ crumbs, pseudoSelected, pathFor, overlayInfo });

test('the parents are the breadcrumb without the page and the selection, named without the dot', () => {
  assert.deepEqual(
    parentsOf(CRUMBS).map(({ id, label }) => [id, label]),
    [
      ['layout', 'BaseLayout'],
      ['outer', 'outer'],
      ['inner', 'inner'],
    ],
  );
});

test('an element is itself around its selected ::before or ::after', () => {
  assert.equal(parentsOf(CRUMBS, true).at(-1).id, 'title');
});

test('nothing selected, and an element at the top of the page, have no parents', () => {
  assert.deepEqual(parentsOf([]), []);
  assert.deepEqual(parentsOf(CRUMBS.slice(0, 1)), []);
  assert.deepEqual(parentsOf(CRUMBS.slice(0, 2)), []);
});

const mounted = [];
afterEach(async () => {
  setCanvasFrame(undefined);
  while (mounted.length > 0) {
    const { root, container } = mounted.pop();
    await act(async () => root.unmount());
    container.remove();
  }
});

async function mount(options = {}) {
  const picked = [];
  const container = document.createElement('div');
  container.className = 'preview-overlay-layer';
  document.body.append(container);
  const root = createRoot(container);
  mounted.push({ root, container });
  const draw = (scrolledPx) =>
    act(async () =>
      root.render(
        React.createElement(PreviewOverlays, {
          rects: {
            '0.0': [{ x: 0, y: 60 - scrolledPx, w: 600, h: 400 }],
            '0.0.0.0': [{ x: 10, y: 100 - scrolledPx, w: 100, h: 20 }],
          },
          spacing: {},
          scale: 1,
          selPath: options.selPath ?? '0.0.0.0',
          selOcc: 0,
          hoverPath: options.hoverPath,
          hoverOcc: 0,
          focusPath: undefined,
          focusWhole: true,
          overlayInfo,
          parents: { entries: options.parents ?? parentsOf(CRUMBS), onPick: (id) => picked.push(id) },
        }),
      ),
    );
  await draw(0);
  return { container, picked, draw, tag: () => container.querySelector('.node-outline-pick') };
}
const rows = () => [...document.querySelectorAll('.outline-tag-menu .menu-row')];
const click = (element) => act(async () => element.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true })));
const press = (key) => act(async () => document.activeElement.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
const closed = () => waitFor({ what: 'the stack is closed', read: () => rows().length, until: (count) => count === 0 });

test('clicking the tag stacks the parents outermost first, and picking one selects it and closes the stack', async () => {
  const { tag, picked } = await mount();
  assert.deepEqual(rows(), []);
  await click(tag());
  assert.deepEqual(
    rows().map((row) => row.textContent),
    ['BaseLayout', 'outer', 'inner'],
  );
  assert.ok(rows()[0].querySelector('.outline-tag-icon.component'), 'a component keeps its own color');
  await click(rows()[1]);
  assert.deepEqual(picked, ['outer']);
  await closed();
});

test('the keyboard starts on the nearest parent and climbs from there', async () => {
  const { tag, picked } = await mount();
  await click(tag());
  assert.equal(document.activeElement.textContent, 'inner');
  await press('ArrowUp');
  assert.equal(document.activeElement.textContent, 'outer');
  await press('Enter');
  assert.deepEqual(picked, ['outer']);
  await closed();
});

test('Escape closes the stack and selects nothing', async () => {
  const { tag, picked } = await mount();
  await click(tag());
  await press('Escape');
  await closed();
  assert.deepEqual(picked, []);
});

test('the stack closes once the page scrolls away from it, and not for a move within the tag', async () => {
  const { tag, draw } = await mount();
  await click(tag());
  await draw(5);
  assert.equal(rows().length, 3);
  await draw(40);
  await closed();
});

test('only a selection with parents has a tag to click', async () => {
  const hovering = await mount({ hoverPath: '0.0' });
  assert.equal(hovering.container.querySelectorAll('.node-outline.hover .node-outline-pick').length, 0);
  assert.equal(hovering.container.querySelector('.node-outline.hover .node-outline-tag').textContent, '.outer');
  const alone = await mount({ parents: [] });
  assert.equal(alone.container.querySelectorAll('.node-outline-pick').length, 0);
  assert.equal(alone.container.querySelector('.node-outline.sel .node-outline-tag').textContent, '.title');
});

test('a wheel over the tag scrolls the page under it', async () => {
  const told = [];
  const { tag } = await mount();
  setCanvasFrame({ postMessage: (message) => told.push(message) });
  const wheel = new dom.window.WheelEvent('wheel', { deltaY: 40, clientX: 12, clientY: 90, bubbles: true, cancelable: true });
  tag().dispatchEvent(wheel);
  assert.equal(wheel.defaultPrevented, true);
  const scroll = told.find((message) => message.type === 'avb:app-wheel');
  assert.deepEqual([scroll.x, scroll.y, scroll.deltaY], [12, 90, 40]);
});
