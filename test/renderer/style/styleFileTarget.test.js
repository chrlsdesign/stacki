// Goal: a style is saved in the file "Add custom styles in" shows, at every breakpoint. Left to the
// panel, a breakpoint's first style joins the file the selector's Desktop styles are in, whatever other
// files hold that breakpoint; once the person picks a file, or a breakpoint row written in one, every
// edit of that selection goes there, over rules the selector has elsewhere.
// Method: the real StylePanel over a page with its own `<style>` and one stylesheet (the shared harness).
// Each case edits Gap and reads which file received the value, and what the location link showed. The
// fixtures put the same class, or the same breakpoint on another class of the element, in either file.
// Then the pure decisions behind it as tables, with the rows that must not move.

const test = require('node:test');
const assert = require('node:assert/strict');
const { mountStylePanel, press } = require('../../helpers/stylePanelHarness.js');
const load = require('../../helpers/rendererModule');
const { waitFor } = require('../../helpers/waitFor.js');
const wrapper = load('src/features/style/model/queryWrapper.ts');
const { selectorHomeKey } = load('src/features/style/model/selectorHome.ts');

const PHONE_PX = 400;
const DESKTOP_PX = 1440;
const PHONE = '@media (width < 30rem)';
const CARD = '.card { display: grid; gap: 1rem; }';
const CARD_PHONE = `${PHONE} { .card { gap: 2rem; } }`;
// A utility class of the same element, styled on Phone in the stylesheet.
const TEXT_PHONE = `.u-text { color: red; }\n${PHONE} { .u-text { color: blue; } }`;
const GLOBAL = 'src/styles/global.css';
const LOCAL = '<style>';
// An open component's own styles go by the component's name.
const COMPONENT = 'Card';
const shownFor = (file, openFile) => (openFile === 'component' && file === LOCAL ? COMPONENT : file);

let projects = 0;

async function mount(testContext, { local, global, widthPx, openFile = 'page' }) {
  const element = (id, classes = 'card u-text') => ({ id, kind: 'element', name: 'div', props: { class: { type: 'string', value: classes } }, children: [] });
  // n3's classes together have no rule; n4 renders only the class its component's instance passed in.
  const passed = { id: 'n4', kind: 'element', name: 'div', props: { 'class:list': { type: 'expr', value: '[className]' } }, children: [] };
  const style = { id: 'n9', kind: 'raw', name: 'style', inner: local, props: {}, children: [] };
  const panel = await mountStylePanel({
    sheets: [{ rel: GLOBAL, css: global }],
    nodes: [element('n1'), element('n2'), element('n3', 'card plain'), passed, style],
    markup:
      '<div class="card u-text" data-avb-p="n1">a</div><div class="card u-text" data-avb-p="n2">b</div>' +
      '<div class="card plain" data-avb-p="n3">c</div><div class="hero_copy" data-avb-p="n4">d</div>',
    selectedId: 'n1',
    ...(openFile === 'component'
      ? {
          openFile: {
            openFileKind: 'component',
            openFilePath: `/fixture/src/components/${COMPONENT}.astro`,
            contextPagePath: '/fixture/src/pages/index.astro',
          },
        }
      : {}),
  });
  testContext.after(() => panel.unmount());
  const saved = [];
  projects += 1;
  const save = (...edit) => {
    saved.push(JSON.stringify(edit));
    return { ok: true };
  };
  // A project of its own: the follow mode and a pin are kept per project.
  panel.rerender({
    project: { path: `/file-target-${projects}` },
    canvasWidthPx: DESKTOP_PX,
    onCanvasWidth() {},
    onDesktopCanvas() {},
    onWriteStyleNode: save,
    onStyleNodeChange: save,
  });
  await panel.settle();
  panel.select('n2');
  await panel.settle();
  panel.rerender({ canvasWidthPx: widthPx });
  await panel.settle();
  if (openFile === 'component') {
    await showsFile(panel, COMPONENT);
  }
  return { panel, saved };
}

/** Waits until "Add custom styles in" names this file: the panel reads a newly opened component a moment after it opens. */
const showsFile = (panel, name) =>
  waitFor({ what: `"Add custom styles in" to show ${name}`, read: () => linkOf(panel)?.textContent.trim(), until: (shown) => shown === name });
const linkOf = (panel) => panel.container.querySelector('.embed-editor_source-link');
const optionsOf = (panel) => [...panel.window.document.querySelectorAll('[role=option],[role=menuitem],[role=menuitemradio]')];

async function choose(panel, trigger, find) {
  await panel.user('open the list', () => press(panel, trigger));
  const row = find(optionsOf(panel));
  assert.ok(row, 'the row is listed');
  await panel.user('pick the row', () => press(panel, row));
}

const pickFile = (panel, name) =>
  choose(panel, panel.container.querySelector('button.embed-editor_source-link, .embed-editor_source-link button') ?? linkOf(panel), (rows) =>
    rows.find((row) => row.textContent.includes(name)),
  );

/** Edits Gap and answers which file took the value and which one the panel named before the edit. */
async function editGap({ panel, saved }, value = '7rem') {
  const shown = linkOf(panel).textContent.trim();
  const input = [...panel.container.querySelectorAll('input')].find((field) => /gap/i.test(field.closest('.embed-editor_size-row')?.textContent ?? ''));
  assert.ok(input, 'the Gap field is drawn');
  await panel.user('type a gap', () => {
    input.focus();
    Object.getOwnPropertyDescriptor(panel.window.HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new panel.window.Event('input', { bubbles: true }));
    input.dispatchEvent(new panel.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  });
  const files = [];
  if (panel.writes.some((write) => write.css.includes(value))) {
    files.push(GLOBAL);
  }
  if (saved.some((edit) => edit.includes(value))) {
    files.push(LOCAL);
  }
  return { shown, files, css: panel.writes.at(-1)?.css, local: saved.at(-1) };
}

const AUTOMATIC = [
  { name: 'another class has the breakpoint in the stylesheet', local: CARD, global: TEXT_PHONE, widthPx: PHONE_PX, file: LOCAL },
  { name: 'the class is in both files, the breakpoint in neither', local: CARD, global: '.card { color: red; }', widthPx: PHONE_PX, file: LOCAL },
  { name: 'the class already has the breakpoint in its own file', local: `${CARD}\n${CARD_PHONE}`, global: TEXT_PHONE, widthPx: PHONE_PX, file: LOCAL },
  { name: 'the class is only in the stylesheet', local: '.other { color: red; }', global: CARD, widthPx: PHONE_PX, file: GLOBAL },
  { name: 'Desktop', local: CARD, global: TEXT_PHONE, widthPx: DESKTOP_PX, file: LOCAL },
  { name: 'a component, the class in its own styles', local: CARD, global: TEXT_PHONE, widthPx: PHONE_PX, file: LOCAL, openFile: 'component' },
];
for (const { name, file, ...fixture } of AUTOMATIC) {
  test(`left to the panel, ${name}: the style is saved in the file shown`, async (testContext) => {
    const result = await editGap(await mount(testContext, fixture));
    assert.deepEqual(result.files, [file]);
    assert.equal(result.shown, shownFor(file, fixture.openFile));
  });
}

const PICKED = [
  { name: 'Desktop, the class in the stylesheet', local: '.other { color: red; }', global: CARD, widthPx: DESKTOP_PX, file: LOCAL },
  { name: 'Desktop, the class in the page', local: CARD, global: TEXT_PHONE, widthPx: DESKTOP_PX, file: GLOBAL },
  {
    name: 'Phone, the class has that breakpoint in the stylesheet',
    local: '.other { color: red; }',
    global: `${CARD}\n${CARD_PHONE}`,
    widthPx: PHONE_PX,
    file: LOCAL,
  },
  {
    name: 'Phone, the class has that breakpoint in the page',
    local: `${CARD}\n${CARD_PHONE}`,
    global: '.other { color: red; }',
    widthPx: PHONE_PX,
    file: GLOBAL,
  },
];
for (const { name, file, ...fixture } of PICKED) {
  test(`a picked file takes the edit, ${name}`, async (testContext) => {
    const mounted = await mount(testContext, fixture);
    await pickFile(mounted.panel, file);
    const result = await editGap(mounted);
    assert.deepEqual(result.files, [file]);
    assert.equal(result.shown, file);
    if (fixture.widthPx === PHONE_PX) {
      assert.match(file === GLOBAL ? result.css : result.local, /width < 30rem/, 'the value is in the breakpoint, not in Base');
    }
  });
}

test('picking a file writes nothing, and the rule in the other file is left as it is', async (testContext) => {
  const mounted = await mount(testContext, { local: '.other { color: red; }', global: `${CARD}\n${CARD_PHONE}`, widthPx: PHONE_PX });
  await pickFile(mounted.panel, LOCAL);
  assert.deepEqual([mounted.panel.writes.length, mounted.saved.length], [0, 0]);
  await editGap(mounted);
  assert.equal(mounted.panel.writes.length, 0, 'the stylesheet other pages share is not touched');
});

test('a pick holds from Phone to Desktop and back', async (testContext) => {
  const mounted = await mount(testContext, { local: CARD, global: TEXT_PHONE, widthPx: PHONE_PX });
  await pickFile(mounted.panel, GLOBAL);
  mounted.panel.rerender({ canvasWidthPx: DESKTOP_PX });
  await mounted.panel.settle();
  assert.equal(linkOf(mounted.panel).textContent.trim(), GLOBAL);
  mounted.panel.rerender({ canvasWidthPx: PHONE_PX });
  await mounted.panel.settle();
  assert.deepEqual((await editGap(mounted)).files, [GLOBAL]);
});

test('inside a component a pick ends with the selection, and the next element starts in the component', async (testContext) => {
  const mounted = await mount(testContext, { local: CARD, global: TEXT_PHONE, widthPx: PHONE_PX, openFile: 'component' });
  await pickFile(mounted.panel, GLOBAL);
  assert.equal(linkOf(mounted.panel).textContent.trim(), GLOBAL);
  // Its class has no Phone rule yet, so only where the selection starts decides the file.
  mounted.panel.select('n3');
  await mounted.panel.settle();
  await showsFile(mounted.panel, COMPONENT);
  const result = await editGap(mounted);
  assert.equal(result.shown, COMPONENT);
  assert.deepEqual(result.files, [LOCAL]);
});

test('a class the instance passed in starts at the page side after a pick, and the component element after it does not', async (testContext) => {
  const { panel } = await mount(testContext, { local: CARD, global: '.hero_copy { color: red; }', widthPx: DESKTOP_PX, openFile: 'component' });
  await pickFile(panel, GLOBAL);
  await pickFile(panel, LOCAL);
  assert.equal(linkOf(panel).textContent.trim(), COMPONENT);
  panel.select('n4');
  await showsFile(panel, GLOBAL);
  panel.select('n3');
  await showsFile(panel, COMPONENT);
});

test('picking a breakpoint row written in one file picks that file', async (testContext) => {
  const mounted = await mount(testContext, { local: `${CARD}\n${CARD_PHONE}`, global: `.card { color: red; }\n${CARD_PHONE}`, widthPx: PHONE_PX });
  const { panel } = mounted;
  assert.equal(linkOf(panel).textContent.trim(), LOCAL);
  const trigger = panel.container.querySelector('.embed-editor_context-select .u-select-button');
  let rows = 0;
  await choose(panel, trigger, (options) => {
    const phones = options.filter((row) => row.textContent.includes('30rem'));
    rows = phones.length;
    return phones.find((row) => row.getAttribute('aria-selected') !== 'true');
  });
  assert.equal(rows, 2, 'one Phone row per file');
  const result = await editGap(mounted);
  assert.equal(result.shown, GLOBAL);
  assert.deepEqual(result.files, [GLOBAL]);
});

const FIRST_FILE = 'file:/p/a.css';
const SECOND_FILE = 'file:/p/b.css';
const at = (placed, file) => wrapper.sourcedContextKey(placed, file);
const NESTED = `.card { ${PHONE} }`;

test('contextKeyInFile: the same query in the file, and the keys that name no file or one block stay', () => {
  const move = (key, file, picked = false) => wrapper.contextKeyInFile(key, { key: file, picked });
  assert.equal(move(at(PHONE, FIRST_FILE), SECOND_FILE), at(PHONE, SECOND_FILE));
  assert.equal(move(at(PHONE, FIRST_FILE), FIRST_FILE), at(PHONE, FIRST_FILE));
  assert.equal(move(at(PHONE, FIRST_FILE), undefined), at(PHONE, FIRST_FILE));
  assert.equal(move(at(PHONE, FIRST_FILE), ''), at(PHONE, FIRST_FILE));
  for (const key of ['', 'bp:tablet', PHONE]) {
    assert.equal(move(key, SECOND_FILE, true), key);
  }
  assert.equal(move(at(NESTED, FIRST_FILE), SECOND_FILE), at(NESTED, FIRST_FILE), 'a nested query is one block');
  assert.equal(move(at(NESTED, FIRST_FILE), SECOND_FILE, true), at(PHONE, SECOND_FILE), 'until the person picks another file');
});

test('selectorHomeKey: a breakpoint with no rule uses the file the Base styles are edited in', () => {
  const rule = (embedKey, order, text, context = '') => ({ embedKey, order, context, selectorTexts: [text] });
  const both = [rule('global', 0, '.card'), rule('page', 1, '.card')];
  assert.equal(selectorHomeKey(both, '', '.card'), 'page');
  assert.equal(selectorHomeKey(both, PHONE, '.card'), 'page');
  assert.equal(selectorHomeKey([...both, rule('global', 0, '.card', PHONE)], PHONE, '.card'), 'global', 'a rule in the breakpoint wins');
  assert.equal(selectorHomeKey([rule('global', 0, '.card'), rule('page', 1, '.card.is-x', '@media print')], PHONE, '.card.is-x'), 'page', 'exact over a part');
});
