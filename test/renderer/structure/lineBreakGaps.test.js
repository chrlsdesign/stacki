// Goal: the space between two inline tags written on separate lines stays in the page but is no layer. The parser
// keeps a " " text node for every gap in an inline run, because `<b>a</b> <i>b</i>` needs its space; drawn as rows,
// the gaps that are only a line break and indent read as empty text layers. Methodology: parse real templates, read
// which gaps are marked, print them back, then draw the parsed tree in the Navigator (jsdom) and read its rows, its
// drop lines, its arrow keys and what a drop beside a hidden gap does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
global.window = dom.window;
global.document = dom.window.document;
global.navigator = dom.window.navigator;
global.Element = dom.window.Element;
global.HTMLElement = dom.window.HTMLElement;
global.Node = dom.window.Node;
global.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.Element.prototype.scrollIntoView = function scrollIntoView() {};

const React = require('react');
const { act } = require('react');
const { createRoot } = require('react-dom/client');
const load = require('../../helpers/rendererModule');
const { parsePage, serializePage } = require('#dist/electron/parse/astroParser.js');
const { parsePageResult } = require('#dist/shared/page/pageNode.js');
const { isLineBreakGap } = load('src/editor/treeSelection.ts');
const { amongRows, dropsAcrossGapOnly, findVisibleNode } = load('src/features/structure/structureModel.ts');
const StructurePanel = loadPanel();

// The panel shares this file's React, which the plain module loader would bundle a second copy of.
function loadPanel() {
  const directory = repoPath('node_modules/.stacki-test');
  fs.mkdirSync(directory, { recursive: true });
  const outfile = path.join(directory, 'lineBreakGaps.bundle.js');
  buildSync({
    entryPoints: [repoPath('src/features/structure/StructurePanel.tsx')],
    outfile,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    logLevel: 'silent',
  });
  return require(outfile).default;
}

const nodesOf = (source) => {
  const parsed = parsePageResult(parsePage(source));
  assert.equal(parsed.editable, true);
  return parsed.model.nodes;
};
const LINKS = '<nav>\n  <a href="/one">One</a>\n  <a href="/two">Two</a>\n\n  <a href="/three">Three</a>\n</nav>\n';

test('only a gap that is a line break and indent is marked', () => {
  const gaps = (source) =>
    nodesOf(source)[0]
      .children.filter((node) => node.kind === 'text' && node.value === ' ')
      .map(isLineBreakGap);
  assert.deepEqual(gaps(LINKS), [true, true], 'a line break, and a blank line');
  assert.deepEqual(gaps('<p><b>a</b> <i>b</i></p>\n'), [false], 'a space typed on one line is words');
  assert.deepEqual(gaps('<p>\r\n\t<b>a</b>\r\n\t<i>b</i>\r\n</p>\r\n'), [true], 'Windows line endings and tabs');
  assert.deepEqual(gaps('<p>\n  <b>a</b>\n  \u00a0<i>b</i>\n</p>\n'), [false], 'a no-break space is chosen, not layout');
});

test('a gap with words typed into it is a layer again', () => {
  const gap = nodesOf(LINKS)[0].children[1];
  assert.equal(isLineBreakGap(gap), true);
  assert.equal(isLineBreakGap({ ...gap, value: ' and ' }), false);
});

test('the marked gaps are written back unchanged', () => {
  for (const source of [LINKS, '<p><b>a</b> <i>b</i></p>\n']) {
    const parsed = parsePage(source);
    assert.equal(serializePage(parsed.model), source);
  }
});

test('arrows and drops step over a hidden gap', () => {
  const nodes = nodesOf(LINKS);
  const [nav] = nodes;
  const [one, gap, two] = nav.children;
  const found = amongRows(findVisibleNode(nodes, one.id));
  assert.equal(found.siblings[found.index + 1], two);
  assert.equal(amongRows(findVisibleNode(nodes, gap.id)).siblings.includes(gap), true, 'the node itself keeps its place');
  assert.equal(dropsAcrossGapOnly(nodes, one.id, { parentId: nav.id, index: 2 }), true, 'right under its own row');
  assert.equal(dropsAcrossGapOnly(nodes, two.id, { parentId: nav.id, index: 1 }), true, 'right above its own row');
  assert.equal(dropsAcrossGapOnly(nodes, one.id, { parentId: nav.id, index: 3 }), false, 'past the next link');
  assert.equal(dropsAcrossGapOnly(nodes, one.id, { parentId: undefined, index: 1 }), false, 'another list');
});

test('the Navigator draws no row for the gap, keeps its drop line, and walks past it', async (context) => {
  const container = dom.window.document.getElementById('root');
  const root = createRoot(container);
  context.after(() => act(async () => root.unmount()));
  const selected = [];
  const moved = [];
  const draw = (nodes, selectedId) =>
    act(async () => {
      root.render(
        React.createElement(StructurePanel, {
          key: nodes[0].id + nodes[0].name,
          pageState: { editable: true, model: { nodes, imports: [] } },
          layouts: [],
          currentLayoutName: '',
          selectedId,
          onSelect: (id) => selected.push(id),
          onDropComponent: () => {},
          onMoveNode: (id, target) => moved.push({ id, ...target }),
          onRemoveNode: () => {},
          onCopyNode: () => {},
          onDuplicateNode: () => {},
          onPasteNode: () => {},
          onChangeLayout: () => {},
          onCodeChange: () => {},
          onOpenCodePanel: () => {},
          onHoverNode: () => {},
          onOpenComponent: () => {},
          hasClipboard: false,
        }),
      );
    });
  const rowIds = () => [...container.querySelectorAll('.structure-node[data-node-id]')].map((row) => row.getAttribute('data-node-id'));

  const nodes = nodesOf(LINKS);
  const [nav] = nodes;
  const links = nav.children.filter((node) => node.kind === 'element').map((node) => node.id);
  assert.equal(links.length, 3);
  await draw(nodes, links[0]);
  assert.deepEqual(
    rowIds().filter((id) => id !== 'frontmatter'),
    [nav.id, ...links],
  );
  const lines = [...container.querySelectorAll(`[data-drop-parent="${nav.id}"]`)].map((line) => Number(line.getAttribute('data-drop-index')));
  assert.deepEqual(lines, [0, 1, 2, 3, 4, 5], 'every place in the file still has a drop line');

  await act(async () => dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowRight' })));
  assert.deepEqual(selected, [links[1]], 'the next link, not the gap');

  const dropAt = (index, id) =>
    act(async () => {
      const event = new dom.window.Event('drop', { bubbles: true, cancelable: true });
      const data = { 'avb/node': id };
      event.dataTransfer = { types: Object.keys(data), getData: (type) => data[type] ?? '' };
      container.querySelector(`[data-drop-parent="${nav.id}"][data-drop-index="${index}"]`).dispatchEvent(event);
    });
  await dropAt(2, links[0]);
  assert.deepEqual(moved, [], 'dropped right under its own row: nothing moves');
  await dropAt(4, links[0]);
  assert.deepEqual(moved, [{ id: links[0], parentId: nav.id, index: 4 }]);

  const sentence = nodesOf('<p><b>a</b> <i>b</i></p>\n');
  await draw(sentence, undefined);
  assert.deepEqual(
    rowIds().filter((id) => id !== 'frontmatter'),
    [sentence[0].id, ...sentence[0].children.map((node) => node.id)],
    'a typed space keeps its row',
  );
});
