// Goal: what is styled on a device shows on that device, also when a size is nested in the class
// (`.copy { @media (width < 30rem) { … } }`, which the Add query form writes) and other sizes are written below it.
//   - a nested or misplaced phone size that a wider one takes over is not edited: a block below the wider ones is;
//   - a wider size first styled while the class nests a narrower one is nested above it, so the phone keeps its value;
//   - Add query nests a size only where it would show;
//   - a row nested in one class is no target for another class of the same element;
//   - what the author wrote is never moved or removed.
// Method: the real StylePanel through the shared harness, one device after another, the background colour edited on
// each. What wins at a width is read from the written stylesheet: the last declaration whose queries hold there, as
// the cascade resolves one selector.
const test = require('node:test');
const assert = require('node:assert/strict');
const postcss = require('postcss');
const loadRenderer = require('../../helpers/rendererModule.js');
const { mountStylePanel, press } = require('../../helpers/stylePanelHarness.js');
const { skippedNestedRows } = loadRenderer('src/features/style/embed/nestedRows.ts');
const { ensureQueryBlock } = loadRenderer('src/features/style/model/css.ts');
const { parseRegion } = loadRenderer('src/features/style/model/cssRegions.ts');
const { queryWidthMatch } = loadRenderer('src/features/style/model/queryWidth.ts');

const GREY = 'rgb(230, 230, 230)';
const PURPLE = 'rgb(214, 12, 250)';
const GREEN = 'rgb(38, 255, 49)';
const CYAN = 'rgb(54, 244, 247)';
const NEW = '#123456';
const NESTED = `.copy {\n\twidth: 12.5rem;\n\tbackground-color: ${GREY};\n\t@media (width < 30rem){\n\t\tbackground-color: ${PURPLE};\n\t\theight: 5rem;\n\t}\n}\n`;
const PLAIN = `.copy {\n\twidth: 12.5rem;\n\tbackground-color: ${GREY};\n}\n`;
const at = (query, declaration) => `@media (${query}) {\n\t.copy {\n\t\t${declaration};\n\t}\n}\n`;
const WIDER = at('width < 64rem', `background-color: ${GREEN}`) + at('width < 48rem', `background-color: ${CYAN}`);
const WIDTHS = { desktop: 1440, laptop: 1023, tablet: 767, phone: 479 };

function shownAt(css, widthPx, props = ['background-color', 'background']) {
  let won;
  postcss.parse(css).walkDecls((declaration) => {
    if (!props.includes(declaration.prop)) {
      return;
    }
    for (let around = declaration.parent; around.type !== 'root'; around = around.parent) {
      if (around.type === 'atrule' && queryWidthMatch(`@media ${around.params}`, widthPx, 16).kind !== 'match') {
        return;
      }
    }
    won = declaration.value;
  });
  return won;
}
const shownOn = (css) => Object.fromEntries(Object.entries(WIDTHS).map(([device, widthPx]) => [device, shownAt(css, widthPx)]));

let counter = 0;
async function mount(context, css, options = {}) {
  const panel = await mountStylePanel({
    sheets: [{ rel: 'src/styles/global.css', css }],
    nodes: [{ id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: options.classes ?? 'copy' } }, children: [] }],
    markup: `<div class="${options.classes ?? 'copy'}" data-avb-p="n1">a</div>`,
    selectedId: 'n1',
    ...(options.openFile === undefined ? {} : { openFile: options.openFile }),
  });
  context.after(() => panel.unmount());
  panel.smallerBreakpointEdits('only-down');
  counter += 1;
  panel.rerender({
    project: { path: `/fixture-nested-${counter}` },
    device: 'desktop',
    canvasWidthPx: WIDTHS.desktop,
    onDesktopCanvas() {},
    onCanvasWidth: (canvasWidthPx) => queueMicrotask(() => panel.rerender({ device: 'custom', canvasWidthPx })),
  });
  await panel.settle();
  const click = async (device) => {
    panel.rerender({ device, canvasWidthPx: WIDTHS[device] });
    await panel.settle();
    await panel.settle();
  };
  return { panel, click };
}

const text = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const trigger = (panel) => panel.container.querySelector('.embed-editor_context-select .u-select-button');
const colorField = (panel) => [...panel.container.querySelectorAll('input')].find((input) => /^(rgb\(|#|red)/.test(input.value));

async function setBackground(panel, value) {
  const input = colorField(panel);
  assert.ok(input, 'the background colour field is drawn');
  input.focus();
  Object.getOwnPropertyDescriptor(panel.window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new panel.window.Event('input', { bubbles: true }));
  input.dispatchEvent(new panel.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await panel.settle();
  return panel.writes.at(-1).css;
}

const RED = '@media (max-width: 600px){\n\t.copy{\n\t\tbackground: red;\n\t}\n}\n';
const LAYOUT = { openFileKind: 'layout', openFilePath: '/fixture/src/layouts/BaseLayout.astro' };
for (const [name, css, shown, options] of [
  ['nested above the wider sizes', NESTED + WIDER, CYAN],
  ['nested above the wider sizes, with a layout open', NESTED + WIDER, CYAN, { openFile: LAYOUT }],
  ['nested above a hand-written max-width: 600px too', NESTED + WIDER + RED, CYAN],
  ['at the top level above the wider sizes', PLAIN + at('width < 30rem', `background-color: ${PURPLE}`) + WIDER, undefined],
  [
    'nested above a wider nested size',
    `.copy {\n\tbackground-color: ${GREY};\n\t@media (width < 30rem) {\n\t\tbackground-color: ${PURPLE};\n\t}\n\t@media (width < 48rem) {\n\t\tbackground-color: ${CYAN};\n\t}\n}\n`,
    CYAN,
  ],
]) {
  test(`a phone size ${name}: the edit shows on Phone and nowhere else, and nothing is moved`, async (context) => {
    const { panel, click } = await mount(context, css, options);
    await click('phone');
    assert.match(text(trigger(panel)), /< 30rem/);
    if (shown !== undefined) {
      assert.equal(colorField(panel).value, shown, 'the field shows the value the page shows');
    }
    const first = await setBackground(panel, NEW);
    assert.deepEqual(shownOn(first), { ...shownOn(css), phone: NEW }, first);
    assert.ok(first.startsWith(css.trimEnd()), `what was written stays as it was\n${first}`);
    const second = await setBackground(panel, '#abcdef');
    assert.equal(second, first.replace(NEW, '#abcdef'), 'the next edit changes the same block');
  });
}

test('a phone size nested in the class is edited in place while it wins', async (context) => {
  const { panel, click } = await mount(context, NESTED);
  await click('phone');
  assert.equal(await setBackground(panel, NEW), NESTED.replace(PURPLE, NEW));
});

test('styling the wider sizes after a nested phone size leaves the phone as it was', async (context) => {
  const { panel, click } = await mount(context, NESTED);
  await click('tablet');
  await setBackground(panel, CYAN);
  await click('laptop');
  const wider = await setBackground(panel, GREEN);
  assert.deepEqual(shownOn(wider), { desktop: GREY, laptop: GREEN, tablet: CYAN, phone: PURPLE }, wider);
  await click('phone');
  const phone = await setBackground(panel, NEW);
  assert.deepEqual(shownOn(phone), { desktop: GREY, laptop: GREEN, tablet: CYAN, phone: NEW }, phone);
  assert.equal(phone.match(/@media/g).length, 3, 'one block for each size');
});

test('a nested row is skipped for another class of the same element, and kept for what the class holds', () => {
  const css = NESTED;
  const documents = [{ source: { key: 'global' }, regions: [parseRegion({ start: 0, end: css.length, css, root: undefined })] }];
  const matching = (...selectors) => ({ base: [{ matchedSelectors: selectors.map((selector) => ({ text: selector })) }], conditional: [] });
  const skippedFor = (active, model) => [...skippedNestedRows(documents, model, active)];
  assert.deepEqual(skippedFor('.copy', matching('.copy', '.is-dark')), []);
  assert.equal(skippedFor('.is-dark', matching('.copy', '.is-dark')).length, 1, '.is-dark inside .copy is not this element');
  assert.deepEqual(skippedFor('.title', matching('.title')), [], 'an element inside .copy is styled there');
});

async function addPhoneQuery(panel, direction) {
  await panel.user('open the list', () => press(panel, trigger(panel)));
  const footer = [...document.querySelectorAll('.u-select-footer [role="option"]')].find((row) => text(row).includes('Add query'));
  await panel.user('press Add query', () => press(panel, footer));
  const form = panel.container.querySelector('.embed-editor_add-query.is-suggested');
  if (direction !== undefined) {
    const button = [...form.querySelectorAll('.embed-editor_add-query-direction [role="radio"], .embed-editor_add-query-direction button')].find((entry) =>
      text(entry).includes(direction),
    );
    await panel.user(direction, () => press(panel, button));
  }
  const phone = [...form.querySelectorAll('.embed-editor_aq-row')].find((row) => text(row).includes('30rem'));
  await panel.user('add Phone', () => press(panel, phone));
  await panel.settle();
}

test('Add query nests a size in the class where it shows, and writes it below the wider sizes where it would not', async (context) => {
  const alone = await mount(context, PLAIN + at('width < 48rem', 'color: red').replace(/\.copy/, '.other'));
  await addPhoneQuery(alone.panel);
  assert.match(alone.panel.writes.at(-1).css, /\.copy \{[^}]*@media \(width < 30rem\)/, 'nothing takes it over: nested, as the form says');
  const below = await mount(context, PLAIN + WIDER);
  await addPhoneQuery(below.panel);
  const css = below.panel.writes.at(-1).css;
  assert.ok(css.startsWith((PLAIN + WIDER).trimEnd()), css);
  assert.match(css.slice((PLAIN + WIDER).trimEnd().length), /^\s*@media \(width < 30rem\) \{\s*\}\s*$/);
});

const phoneRows = () => [...document.querySelectorAll('.embed-editor_context-select [role="option"]')].filter((row) => /30rem/.test(text(row)));

for (const [name, css, from] of [
  ['nested, from Desktop', PLAIN, 'desktop'],
  ['nested, from Tablet with its own colour', NESTED.replace('30rem', '48rem'), 'tablet'],
  ['below the wider sizes, from Desktop', PLAIN + WIDER, 'desktop'],
]) {
  test(`Add query makes the added size the one edited next: ${name}`, async (context) => {
    const { panel, click } = await mount(context, css);
    await click(from);
    await addPhoneQuery(panel, 'Desktop first');
    await panel.settle();
    const added = panel.writes.at(-1).css;
    assert.doesNotMatch(added, /@media[^{]*;/, 'a query is a block, never a statement');
    assert.deepEqual(shownOn(added), shownOn(css), 'adding a size changes nothing that shows');
    assert.match(text(trigger(panel)), /< 30rem/, 'the added size is the target');
    const written = await setBackground(panel, NEW);
    assert.deepEqual(shownOn(written), { ...shownOn(css), phone: NEW }, written);
    await click('desktop');
    assert.equal(text(trigger(panel)), 'Base', 'following goes on from there');
  });
}

test('a phone size with a second block below the wider ones is listed once', async (context) => {
  const { panel, click } = await mount(context, NESTED + WIDER);
  await click('phone');
  await setBackground(panel, NEW);
  await panel.user('open the list', () => press(panel, trigger(panel)));
  assert.equal(phoneRows().length, 1);
});

test('a new block lines up with the blocks above a trailing comment', () => {
  const css = '\n\t.copy {\n\t\tcolor: red;\n\t}\n\n\t/* later */\n';
  const region = parseRegion({ start: 0, end: css.length, css, root: undefined });
  ensureQueryBlock(region, '@media (width < 30rem)');
  assert.match(region.root.toString(), /\n\t@media \(width < 30rem\) \{\n\t\}/);
});
