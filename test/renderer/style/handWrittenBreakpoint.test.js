// Goal: a size written by hand (`max-width: 469px`, `width < 40rem`) is the one the matching canvas device edits,
// so an edit on Phone neither goes to Base, where it reaches Desktop, nor makes a second query beside it.
// Method: the rule over plain rows, then the real StylePanel through the shared harness, with a host that answers
// the panel's canvas request as the app does (the device becomes `custom`). The written stylesheet is read back.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadRenderer = require('../../helpers/rendererModule.js');
const { mountStylePanel, press } = require('../../helpers/stylePanelHarness.js');
const { handWrittenRow, followedRowAt } = loadRenderer('src/features/style/embed/handWrittenBreakpoint.ts');
const { BREAKPOINT_DEFAULT_LIST, resolveBreakpoints } = loadRenderer('shared/properties/projectBreakpoints.ts');
const BREAKPOINT_DEFAULTS = resolveBreakpoints(BREAKPOINT_DEFAULT_LIST);

const row = (query) => ({ key: query, embedAtContext: query });
const standsFor = (id, queries, options = {}) =>
  handWrittenRow({
    contexts: queries.map(row),
    breakpoint: BREAKPOINT_DEFAULTS.find((breakpoint) => breakpoint.id === id),
    breakpoints: BREAKPOINT_DEFAULTS,
    canvas: options.canvas ?? 'device',
    styledKeys: new Set(options.styled ?? []),
    rootFontSizePx: 16,
  })?.key;

const STANDS = [
  ['phone', '@media (max-width: 469px)'],
  ['phone', '@media (max-width: 375px)'],
  ['phone', '@media (width < 40rem)'],
  ['phone', '@media screen and (max-width: 600px)'],
  ['tablet', '@media (max-width: 750px)'],
  ['tablet', '@media (max-width: 991px)'],
  ['laptop', '@media (max-width: 1010px)'],
];
for (const [id, query] of STANDS) {
  test(`${query} stands for ${id}`, () => assert.equal(standsFor(id, [query]), query));
}

const NOT = [
  ['phone', '@media (max-width: 320px)', 'a small phone only'],
  ['phone', '@media (max-width: 767px)', 'reaches Tablet'],
  ['tablet', '@media (width < 40rem)', 'too far below'],
  ['laptop', '@media (max-width: 1200px)', 'reaches Desktop'],
  ['phone', '@media (width >= 30rem)', 'a lower bound'],
  ['phone', '@media (400px <= width <= 469px)', 'a range'],
  ['phone', '@media (max-height: 469px)', 'not a width'],
];
for (const [id, query, reason] of NOT) {
  test(`${query} does not stand for ${id}: ${reason}`, () => assert.equal(standsFor(id, [query]), undefined));
}

test('the closest query wins, unless the element is styled in another', () => {
  const near = '@media (max-width: 469px)';
  const far = '@media (width < 40rem)';
  assert.equal(standsFor('phone', [far, near]), near);
  assert.equal(standsFor('phone', [far, near], { styled: [far] }), far);
  assert.equal(standsFor('phone', [far, near], { canvas: 'width' }), far, 'at a dragged width only a query that holds counts');
});

test('at a dragged width a query that does not hold there is never the target', () => {
  const contexts = [{ key: '' }, row('@media (max-width: 469px)')];
  const at = (widthPx, device) =>
    followedRowAt({
      contexts,
      widthPx,
      breakpoints: BREAKPOINT_DEFAULTS,
      edits: 'only-down',
      device,
      styledKeys: new Set(),
      rootFontSizePx: 16,
      skippedKeys: new Set(),
      unwrittenKey: (query) => query,
    });
  assert.deepEqual(at(479, 'phone'), { key: '@media (max-width: 469px)', moveToPx: 469 });
  assert.deepEqual(at(479, 'custom'), { key: '@media (width < 30rem)', moveToPx: undefined });
  assert.deepEqual(at(469, 'custom'), { key: '@media (max-width: 469px)', moveToPx: undefined });
  assert.deepEqual(at(1440, 'desktop'), { key: '', moveToPx: undefined });
});

const BASE = '.card { display: grid; gap: 1rem; }';
const HAND = '@media (max-width: 469px) { .card { gap: 2rem; } }';
const FORTY = '@media (width < 40rem) { .card { gap: 3rem; } }';
const MOBILE_FIRST = '@media (width >= 48rem) { .card { color: red; } }\n@media (width >= 64rem) { .card { color: blue; } }';
const WIDTHS = { desktop: 1440, tablet: 767, phone: 479 };

let counter = 0;
async function mount(context, rules, edits) {
  const panel = await mountStylePanel({
    sheets: [{ rel: 'src/styles/global.css', css: rules.join('\n') }],
    nodes: [{ id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'card' } }, children: [] }],
    markup: '<div class="card" data-avb-p="n1">a</div>',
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
    project: { path: `/fixture-hand-written-${counter}` },
    device: 'desktop',
    canvasWidthPx: WIDTHS.desktop,
    onDesktopCanvas() {},
    onCanvasWidth: (canvasWidthPx) => {
      moves.push(canvasWidthPx);
      queueMicrotask(() => panel.rerender({ device: 'custom', canvasWidthPx }));
    },
  });
  await panel.settle();
  const click = async (device) => {
    panel.rerender({ device, canvasWidthPx: WIDTHS[device] });
    await panel.settle();
    await panel.settle();
  };
  return { panel, moves, click };
}

const text = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const trigger = (panel) => panel.container.querySelector('.embed-editor_context-select .u-select-button');
const gapField = (panel) =>
  [...panel.container.querySelectorAll('input')].find((candidate) => /gap/i.test(candidate.closest('.embed-editor_size-row')?.textContent ?? ''));

async function setGap(panel, value) {
  const input = gapField(panel);
  assert.ok(input, 'the Gap field is drawn');
  input.focus();
  Object.getOwnPropertyDescriptor(panel.window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new panel.window.Event('input', { bubbles: true }));
  input.dispatchEvent(new panel.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await panel.settle();
  return panel.writes.at(-1).css;
}

for (const edits of ['file', 'only-down']) {
  for (const [name, rules] of [
    ['alone', [BASE, HAND]],
    ['with mobile-first queries', [BASE, HAND, MOBILE_FIRST]],
    ['with width < 40rem', [BASE, FORTY, HAND]],
  ]) {
    test(`Phone edits a hand-written max-width: 469px ${name} (${edits})`, async (context) => {
      const { panel, moves, click } = await mount(context, rules, edits);
      await click('phone');
      assert.match(text(trigger(panel)), /469px/);
      assert.deepEqual(moves, [469], 'the canvas goes inside the query, once');
      const css = await setGap(panel, '9rem');
      assert.match(css, /@media \(max-width: 469px\) \{\s*\.card \{[^}]*9rem/);
      assert.ok(css.includes(BASE), `Desktop is as it was\n${css}`);
      assert.doesNotMatch(css, /30rem/, 'no second phone query');
    });
  }
}

test('Phone edits a hand-written width < 40rem, and the canvas stays', async (context) => {
  const { panel, moves, click } = await mount(context, [BASE, FORTY, MOBILE_FIRST], 'only-down');
  await click('phone');
  const css = await setGap(panel, '9rem');
  assert.deepEqual(moves, []);
  assert.match(css, /@media \(width < 40rem\) \{\s*\.card \{[^}]*9rem/);
  assert.ok(css.includes(BASE), css);
});

test('Tablet next to a hand-written phone size gets its own query, and Desktop still edits Base', async (context) => {
  const { panel, click } = await mount(context, [BASE, HAND], 'only-down');
  await click('phone');
  await click('tablet');
  assert.match(text(trigger(panel)), /48rem/);
  await click('desktop');
  assert.equal(text(trigger(panel)), 'Base');
  const css = await setGap(panel, '9rem');
  assert.match(css, /^\.card \{[^}]*9rem/);
  assert.ok(css.includes(HAND), css);
});

test('picking the hand-written size in the list moves the canvas to it, and the next device click still counts', async (context) => {
  const { panel, moves, click } = await mount(context, [BASE, HAND], 'only-down');
  await panel.user('open the list', () => press(panel, trigger(panel)));
  const option = [...document.querySelectorAll('.embed-editor_context-select [role="option"]')].find((entry) => text(entry).includes('469px'));
  await panel.user('choose the size', () => press(panel, option));
  await panel.settle();
  assert.deepEqual(moves, [469]);
  await click('desktop');
  assert.equal(text(trigger(panel)), 'Base');
});

for (const [edits, expected] of [
  ['only-down', /469px/],
  ['file', /^Base$/],
]) {
  test(`choosing Phone while Base is held (${edits})`, async (context) => {
    const { panel, click } = await mount(context, [BASE, HAND], edits);
    await click('tablet');
    await panel.user('hold Base with the 0 key', () => panel.followToggleKey());
    assert.equal(text(trigger(panel)), 'Base');
    panel.rerender({ device: 'custom', canvasWidthPx: 700 });
    await panel.settle();
    assert.equal(text(trigger(panel)), 'Base', 'a dragged width keeps the hold');
    await click('phone');
    assert.match(text(trigger(panel)), expected);
  });
}
