// Goal: with "Keep edits on smaller screens" on, an edit on Phone in a mobile-first file is written to
// `@media (width < 30rem)` and leaves Base alone, and that is the default; off, it goes to Base; the switch
// applies to a panel that is open; and Base can still be picked, without following moving it off again.
// Method: the real StylePanel through the shared harness over a mobile-first stylesheet, the canvas width
// given as a prop, the setting changed through its own store as the Settings switch does. The written
// stylesheet is read back. The setting is put back after each test, since the store outlives a panel.
const test = require('node:test');
const assert = require('node:assert/strict');
const { mountStylePanel, press } = require('../../helpers/stylePanelHarness.js');

const loadRenderer = require('../../helpers/rendererModule.js');

test('with no choice stored edits stay on smaller sizes, and a stored choice is kept', (context) => {
  const before = Object.getOwnPropertyDescriptor(global, 'window');
  context.after(() => (before === undefined ? delete global.window : Object.defineProperty(global, 'window', before)));
  const startedWith = (stored) => {
    Object.defineProperty(global, 'window', { value: { localStorage: { getItem: () => stored } }, configurable: true, writable: true });
    return loadRenderer('src/lib/smallerBreakpointEdits.ts').smallerBreakpointEdits();
  };
  assert.equal(startedWith(undefined), 'only-down');
  assert.equal(startedWith('file'), 'file');
  assert.equal(startedWith('only-down'), 'only-down');
});

const CSS = '.grid { display: grid; gap: 1rem; }\n@media (width >= 48rem) { .grid { gap: 2rem; } }\n@media (width >= 64rem) { .grid { gap: 3rem; } }';
const node = { id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'grid' } }, children: [] };

let counter = 0;
async function mount(context, widthPx, edits) {
  const panel = await mountStylePanel({
    sheets: [{ rel: 'src/styles/patterns.css', css: CSS }],
    nodes: [node],
    markup: '<div class="grid" data-avb-p="n1">a</div>',
    selectedId: 'n1',
  });
  context.after(() => {
    panel.smallerBreakpointEdits('file');
    panel.unmount();
  });
  panel.smallerBreakpointEdits(edits);
  counter += 1;
  const moves = [];
  panel.rerender({
    project: { path: `/fixture-smaller-edits-${counter}` },
    canvasWidthPx: widthPx,
    onCanvasWidth: (width) => moves.push(width),
    onDesktopCanvas: () => moves.push('desktop'),
  });
  await panel.settle();
  return { panel, moves };
}

const text = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const trigger = (panel) => panel.container.querySelector('.embed-editor_context-select .u-select-button');
const shown = (panel) => text(trigger(panel));

async function setGap(panel, value) {
  const input = [...panel.container.querySelectorAll('input')].find((candidate) => /gap/i.test(candidate.closest('.embed-editor_size-row')?.textContent ?? ''));
  assert.ok(input, 'the Gap field is drawn');
  input.focus();
  Object.getOwnPropertyDescriptor(panel.window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new panel.window.Event('input', { bubbles: true }));
  input.dispatchEvent(new panel.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await panel.settle();
}

test('on, a Phone edit in a mobile-first file goes to the phone query and nothing else changes', async (context) => {
  const { panel } = await mount(context, 400, 'only-down');
  assert.match(shown(panel), /< 30rem/);
  await setGap(panel, '9rem');
  const css = panel.writes.at(-1).css;
  assert.ok(css.startsWith(CSS), `every existing rule is as it was\n${css}`);
  assert.match(css.slice(CSS.length), /@media \(width < 30rem\) \{\s*\.grid \{\s*row-gap: 9rem;/);
});

test('off, the edit goes to Base, and turning the setting on moves the open panel to the phone query', async (context) => {
  const { panel } = await mount(context, 400, 'file');
  assert.equal(shown(panel), 'Base');
  await panel.user('turn the setting on', () => panel.smallerBreakpointEdits('only-down'));
  assert.match(shown(panel), /< 30rem/);
  assert.deepEqual(panel.writes, [], 'the setting writes nothing');
});

test('on, Desktop still edits the query that holds there', async (context) => {
  const { panel } = await mount(context, 1440, 'only-down');
  assert.match(shown(panel), /≥ 64rem/);
});

test('on, picking Base holds Base where the canvas is', async (context) => {
  const { panel, moves } = await mount(context, 400, 'only-down');
  await panel.user('open the list', () => press(panel, trigger(panel)));
  const base = [...document.querySelectorAll('.embed-editor_context-select [role="option"]')].find((option) => text(option).startsWith('Base'));
  await panel.user('choose Base', () => press(panel, base));
  assert.equal(shown(panel), 'Base');
  assert.deepEqual(moves, [], 'no width shows Base alone in this file, so the canvas stays');
});
