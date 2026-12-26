// The selector box works the way Webflow's does: its list says what typing makes and what
// exists, a class chip has a menu, and the States menu switches the picked class's state.
//
// Goal: the label says what a row really makes (a class, or a combo class on an element with
// one already), an existing class is always "class", a second click on a class chip opens its
// menu and never drops the pick, and each menu row asks the host for exactly its edit.
// Method: the real SelectorPicker in JSDOM behind a small host that records what it is asked,
// after the pure state and naming functions.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { listedSelectors, pickSelector, styledSelectors } = require('../../helpers/inheritanceList.js');
const { waitFor } = require('../../helpers/waitFor.js');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const outdir = repoPath('node_modules/.stacki-test');
fs.mkdirSync(outdir, { recursive: true });
const outfile = path.join(outdir, 'selector-box.bundle.js');
require('esbuild').buildSync({
  stdin: {
    contents: `
      export { SelectorPicker } from './src/features/style/embed/SelectorPicker'
      export { selectorLabel, selectorPieces, withoutClass } from './src/features/style/model/selectorPieces'
      export { hasSwitchableState, selectorStateOf, withSelectorState } from './src/features/style/model/selectorState'
      export { saveSeparateClasses } from './src/features/style/model/toolPreferences'
      export { getHost, setHost } from './src/features/style/model/host'
      export { classSwap, copyName } from './src/app/state/appClassMenu'
    `,
    resolveDir: ROOT,
    loader: 'tsx',
  },
  outfile,
  bundle: true,
  format: 'cjs',
  platform: 'node',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
  loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl' },
  logLevel: 'silent',
});

const { window } = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true, url: 'http://localhost/' });
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
window.ResizeObserver = Observer;
window.IntersectionObserver = Observer;
window.Element.prototype.scrollIntoView = () => {};
const shared = [
  'document',
  'navigator',
  'localStorage',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLButtonElement',
  'Element',
  'Node',
  'Window',
  'MutationObserver',
  'DOMRect',
];
for (const [name, value] of Object.entries({
  window,
  ...Object.fromEntries(shared.map((name) => [name, window[name]])),
  ResizeObserver: Observer,
  IntersectionObserver: Observer,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
})) {
  Object.defineProperty(global, name, { value, configurable: true, writable: true });
}

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const box = require(outfile);

const unmounts = [];
test.afterEach(async () => {
  for (const unmount of unmounts.splice(0)) {
    await unmount();
  }
});

const PROJECT = ['button', 'card', 'is-dark', 'second'];

async function mount({ chips, classes: classesAtFirst, tag = 'div', active = chips.at(-1) ?? '' }) {
  let classes = classesAtFirst;
  const asked = [];
  const record =
    (name, answer) =>
    async (...input) => {
      asked.push([name, ...input]);
      return answer(...input);
    };
  const nodes = () => [{ id: 'n1', kind: 'element', name: tag, props: { class: { type: 'string', value: classes.join(' ') } }, children: [] }];
  const setClasses = (next) => {
    classes = next;
    box.setHost({ ...box.getHost(), nodes: nodes() });
  };
  box.setHost({
    projectClasses: PROJECT,
    selectedId: 'n1',
    nodes: nodes(),
    renameClass: record('rename', (from, to) => {
      setClasses(classes.map((name) => (name === from ? to : name)));
      return { tag: 'applied' };
    }),
    duplicateClass: record('duplicate', (names) => {
      const name = `${names.at(-1)}-copy`;
      setClasses(classes.map((each) => (each === names.at(-1) ? name : each)));
      return { tag: 'applied', name };
    }),
    removeClass: record('remove', () => ({ tag: 'applied' })),
  });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let picked = active;
  const chip = (text) => ({ key: text, text, specificity: [0, text.split('.').length - 1, 0], state: '', simple: true, fromComponent: false, inContext: true });
  const repaint = () => root.render(picker());
  const picker = () =>
    React.createElement(box.SelectorPicker, {
      selectors: [...chips, ...(picked === '' || chips.includes(picked) ? [] : [picked])].map(chip),
      suggestions: [{ selector: tag, kind: 'tag' }, ...classes.map((name) => ({ selector: `.${name}`, kind: 'class' }))],
      activeSelector: picked,
      activePicked: true,
      busy: false,
      loading: false,
      onSelect: (selector) => {
        picked = selector;
        repaint();
      },
      onDeselect: () => {
        picked = '';
        repaint();
      },
      onAdd: (selector) => asked.push(['add', selector]),
    });
  await act(async () => repaint());
  unmounts.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const chipOf = (text) => [...container.querySelectorAll('button.embed-editor_selector-chip')].find((entry) => entry.textContent === text);
  const click = (element) => act(async () => element.click());
  const type = (input, text) =>
    act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, text);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  const press = (element, key) => act(async () => element.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
  return {
    container,
    asked,
    picked: () => picked,
    // The box's classes, `*` on those being styled.
    names: () =>
      [...container.querySelectorAll('button.embed-editor_selector-chip')].map(
        (chip) => `${chip.textContent}${chip.classList.contains('is-active') ? '*' : ''}`,
      ),
    header: () => [...container.querySelector('.embed-editor_class-head').children].map((part) => part.textContent).join(' / '),
    back: () => container.querySelector('.embed-editor_class-back'),
    chipOf,
    click,
    type,
    press,
    openWell: () =>
      act(async () =>
        container.querySelector('.embed-editor_selector-well').dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })),
      ),
    field: () => container.querySelector('.embed-editor_selector-add'),
    renameField: () => container.querySelector('.embed-editor_selector-rename'),
    state: () => container.querySelector('.embed-editor_selector-state'),
    // The list as it reads: a heading as `# text`, a row as `text (label)`.
    list: () =>
      [...container.querySelectorAll('.embed-editor_suggest-heading, .embed-editor_suggest-hint, .embed-editor_suggest-item')].map((entry) =>
        entry.classList.contains('embed-editor_suggest-heading')
          ? `# ${entry.textContent}`
          : entry.classList.contains('embed-editor_suggest-hint')
            ? entry.textContent
            : [...entry.children].map((part) => part.textContent).join(' | '),
      ),
    menuRow: (label) => {
      const row = [...document.querySelectorAll('[role^="menuitem"]')].find((entry) => entry.textContent.includes(label));
      assert.ok(row, `the menu has ${label}`);
      return row;
    },
    menuOpen: () => document.querySelector('[role^="menuitem"]') !== null,
  };
}

test('an empty box on an element with a class: a new combo class first, then what exists', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card'], classes: ['card'] });
  await well.openWell();
  assert.deepEqual(well.list(), [
    '# New combo class',
    'Type to create a new combo class',
    '# HTML tag',
    'div | tag',
    '# Existing classes',
    'button | class',
    'is-dark | class',
    'second | class',
  ]);
});

test('an element without a class, or with combo classes off, is offered a new class', async () => {
  box.saveSeparateClasses('off');
  const bare = await mount({ chips: [], classes: [], tag: 'h1' });
  await bare.openWell();
  assert.deepEqual(bare.list().slice(0, 4), ['# New class', 'Type to create a new class', '# HTML tag', 'h1 | tag']);
  box.saveSeparateClasses('on');
  const plain = await mount({ chips: ['.card'], classes: ['card'] });
  await plain.openWell();
  assert.equal(plain.list()[0], '# New class');
  await plain.type(plain.field(), 'fresh');
  assert.deepEqual(plain.list(), ['# New class', 'Create fresh | class']);
});

test('typing: a new name is a combo class, a name that exists is a class', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card'], classes: ['card'] });
  await well.openWell();
  await well.type(well.field(), 'sec');
  assert.deepEqual(well.list(), ['# New combo class', 'Create sec | combo class', '# Existing classes', 'second | class']);
  await well.type(well.field(), 'second');
  assert.deepEqual(well.list(), ['# Existing classes', 'second | class'], 'nothing offers to create it again');
  await well.press(well.field(), 'Enter');
  assert.deepEqual(well.asked, [['add', '.second']]);
  // A utility joins no combo, so it is a class even here.
  await well.type(well.field(), 'u-new');
  assert.equal(well.list()[1], 'Create u-new | class');
});

test('a click on a class chip opens its menu and keeps the pick', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card', '.card.is-dark'], classes: ['card', 'is-dark'] });
  await well.click(well.chipOf('card'));
  assert.equal(well.picked(), '.card.is-dark', 'what is styled is chosen in the Inheriting list');
  await well.click(well.menuRow('Show all styles'));
  assert.equal(well.picked(), '');
});

test('the menu renames, duplicates and removes the class the chip stands for', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card', '.card.is-dark'], classes: ['card', 'is-dark'] });
  const chevron = (text) => well.chipOf(text).querySelector('.embed-editor_selector-chip-menu');
  const clickChevron = async (text) => {
    // The last menu closes with a short fade; a press during it only closes it again.
    global.IS_REACT_ACT_ENVIRONMENT = false; // act would hold the close back until the wait is over
    await waitFor({ what: 'the last menu to close', read: well.menuOpen, until: (open) => !open });
    global.IS_REACT_ACT_ENVIRONMENT = true;
    await act(async () => chevron(text).dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  };
  await clickChevron('is-dark');
  await well.click(well.menuRow('Rename class'));
  assert.equal(well.renameField().value, 'is-dark', 'a combo renames the class it adds');
  await well.type(well.renameField(), '1bad');
  await well.press(well.renameField(), 'Enter');
  assert.deepEqual(well.asked, [], 'a name that is no class is not sent');
  await well.type(well.renameField(), '.is-night');
  await well.press(well.renameField(), 'Enter');
  assert.deepEqual(well.asked.at(-1), ['rename', 'is-dark', 'is-night']);
  assert.equal(well.picked(), '.card.is-night');

  await clickChevron('card');
  await well.click(well.menuRow('Rename class'));
  await well.type(well.renameField(), 'tile');
  await well.press(well.renameField(), 'Escape');
  assert.equal(well.renameField() ?? undefined, undefined);
  assert.equal(well.asked.length, 1, 'Escape renames nothing');

  await clickChevron('is-night');
  await well.click(well.menuRow('Duplicate class'));
  assert.deepEqual(well.asked.at(-1), ['duplicate', ['card', 'is-night']]);
  assert.equal(well.picked(), '.card.is-night-copy');

  await clickChevron('is-night-copy');
  await well.click(well.menuRow('Remove class'));
  assert.deepEqual(well.asked.at(-1), ['remove', 'is-night-copy']);
});

test('the States menu switches the picked class’s state and names it', async () => {
  const well = await mount({ chips: ['.card'], classes: ['card'] });
  await well.click(well.state());
  await well.click(well.menuRow('Hover'));
  assert.equal(well.picked(), '.card:hover');
  assert.equal(well.state().textContent, 'Hover');
  await well.click(well.state());
  await well.click(well.menuRow('Focused (keyboard)'));
  assert.equal(well.picked(), '.card:focus-visible');
  await well.click(well.state());
  await well.click(well.menuRow('None'));
  assert.equal(well.picked(), '.card');
  const none = await mount({ chips: ['.card'], classes: ['card'], active: '' });
  assert.equal(none.state().disabled, true, 'nothing picked has no state');
});

test('switching states keeps the rest of the selector', () => {
  const { withSelectorState, selectorStateOf, hasSwitchableState } = box;
  assert.equal(withSelectorState('.card:hover::after', ':focus'), '.card:focus::after');
  assert.equal(withSelectorState('.nav:hover .card', ':active'), '.nav:hover .card:active');
  assert.equal(withSelectorState('.card:focus-within', ':hover'), '.card:focus-within:hover');
  assert.equal(withSelectorState('.card:focus-visible', ''), '.card');
  assert.equal(selectorStateOf('.card:focus-visible'), ':focus-visible');
  assert.equal(selectorStateOf('.card:hover:focus'), '');
  for (const text of ['', '.a, .b', '.a { .b }']) {
    assert.equal(hasSwitchableState(text), false, text);
  }
});

test('a duplicate takes a free name and the class’s own place on the element', () => {
  assert.equal(box.copyName('card', ['card']), 'card-copy');
  assert.equal(box.copyName('card', ['card', 'card-copy', 'card-copy-2']), 'card-copy-3');
  const rename = { from: 'card', to: 'card-copy' };
  assert.deepEqual(box.classSwap({ class: { type: 'string', value: 'a card b' } }, rename), { class: { type: 'string', value: 'a card-copy b' } });
  assert.deepEqual(box.classSwap({ 'class:list': { type: 'expr', value: "['card', on && 'card']" } }, rename), {
    'class:list': { type: 'expr', value: "['card-copy', on && 'card-copy']" },
  });
  assert.equal(box.classSwap({ class: { type: 'expr', value: 'names' } }, rename), undefined, 'a computed class cannot be swapped');
});

test('the Inheriting list goes from the tag down through each step of the combo, and picks what is styled', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card', '.card.is-dark.wide'], classes: ['card', 'is-dark', 'wide'] });
  assert.equal(well.header(), 'Style selector / Inheriting 1 selector', 'only the steps with styles count');
  assert.deepEqual(await listedSelectors(well.container, act), ['div', '.card', '.card.is-dark', '.card.is-dark.wide']);
  assert.deepEqual(await styledSelectors(well.container, act), ['.card', '.card.is-dark.wide']);
  assert.deepEqual(well.names(), ['card*', 'is-dark*', 'wide*'], 'each class once');

  await pickSelector(well.container, act, '.card.is-dark');
  assert.equal(well.picked(), '.card.is-dark');
  assert.deepEqual(well.names(), ['card*', 'is-dark*'], 'a parent shows only its own classes');
  await pickSelector(well.container, act, '.card');
  assert.deepEqual(well.names(), ['card*']);
  assert.equal(well.header(), 'Back / Inheritance', 'the first class inherits nothing here');
  await well.click(well.back());
  assert.equal(well.picked(), '.card.is-dark.wide');
  assert.deepEqual(well.names(), ['card*', 'is-dark*', 'wide*']);

  await pickSelector(well.container, act, 'div');
  assert.deepEqual(well.names(), []);
  assert.equal(well.container.querySelector('.embed-editor_selector-well .embed-editor_pieces').textContent, 'All div');
});

test('with separate classes the box keeps every class and lights the one styled', async () => {
  box.saveSeparateClasses('on');
  const well = await mount({ chips: ['.card'], classes: ['card', 'is-dark'] });
  assert.deepEqual(well.names(), ['card*', 'is-dark']);
  assert.deepEqual(await listedSelectors(well.container, act), ['div', '.card', '.is-dark']);
  await pickSelector(well.container, act, '.is-dark');
  assert.deepEqual(well.names(), ['card', 'is-dark*']);
  assert.match(well.header(), /^Style selector/);
});

test('removing a class of the combo leaves the rest of it being styled', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card'], classes: ['card', 'is-dark', 'wide'], active: '.card.is-dark.wide' });
  await well.press(well.chipOf('is-dark'), 'Delete');
  assert.deepEqual(well.asked.at(-1), ['remove', 'is-dark']);
  assert.equal(well.picked(), '.card.wide');
});

test('typing a class leaves what is styled alone until one is added', async () => {
  box.saveSeparateClasses('off');
  const well = await mount({ chips: ['.card'], classes: ['card'] });
  await well.openWell();
  await well.type(well.field(), 'fre');
  assert.equal(well.picked(), '.card');
  await act(async () => well.field().blur());
  assert.equal(well.picked(), '.card');
});

test('selectors are read as names, and as code when names cannot say all of it', () => {
  const read = (selector) => box.selectorPieces(selector)?.map((piece) => `${piece.kind}:${piece.text}`);
  assert.deepEqual(read('.card.is-dark:hover'), ['class:card', 'class:is-dark', 'state:hover']);
  assert.deepEqual(read(':where(.heading)::before'), ['class:heading', 'state:before']);
  assert.deepEqual(read('.nav > a[href]'), ['class:nav', 'inside:', 'tag:a', 'attribute:[href]']);
  assert.deepEqual(read('.md\\:flex'), ['class:md:flex']);
  for (const code of [':target', '*', '.a, .b', '.a:not(.b)', '.a + .b', '.a { .b }', '']) {
    assert.equal(read(code), undefined, code);
    assert.equal(box.selectorLabel(code), code);
  }
  assert.equal(box.selectorLabel('.card .title:hover'), 'card › title hover');
  assert.equal(box.withoutClass('.card.is-dark:hover', 'is-dark'), '.card');
  assert.equal(box.withoutClass('.card .title', 'card'), '', 'a nested rule has no remainder of its own');
  assert.equal(box.withoutClass('.card', 'other'), undefined);
});
