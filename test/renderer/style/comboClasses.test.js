// Goal: by default, classes behave as they do in Webflow. Adding `is-dark` to a
// `.card` styles `.card.is-dark`, so other cards keep their look; coming back to that element
// styles the combo again, never `.card`; Backspace takes the last class off. With "Separate
// classes" ticked a new class is styled alone. Utilities (`u-`) and classes a
// component instance passed never join a combo.
// Method: the pure model first. Then the real EmbedEditor mounted in jsdom over a host shaped
// like Desktop's: the page holds one `<style is:global>` node and one div, addClass and
// removeClass change that div as the app would, and the checks read the CSS written to the page
// and the classes on the div. The canvas bridge answers by matching each asked selector's classes.
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');
const { activeSelector } = require('../../helpers/inheritanceList.js');
const { waitFor } = require('../../helpers/waitFor.js');

const directory = repoPath('node_modules/.stacki-test');
fs.mkdirSync(directory, { recursive: true });
const bundle = path.join(directory, 'combo-classes.bundle.js');
esbuild.buildSync({
  stdin: {
    contents: [
      "export { default as EmbedEditor } from './src/features/style/EmbedEditor';",
      "export { setHost } from './src/features/style/model/host';",
      "export { setCanvasFrame, receiveCanvasReply } from './src/editor/canvasQuery';",
      "export { comboLastClass, comboTokens, comboWithAdded } from './src/features/style/model/comboClasses';",
      "export { saveSeparateClasses } from './src/features/style/model/toolPreferences';",
    ].join('\n'),
    resolveDir: ROOT,
    loader: 'tsx',
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
  loader: { '.css': 'empty' },
  logLevel: 'silent',
});

const SIZE = 240;
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
const stored = new Map();
class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}
const globals = {
  window: dom.window,
  document: dom.window.document,
  navigator: dom.window.navigator,
  Element: dom.window.Element,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  Node: dom.window.Node,
  MutationObserver: dom.window.MutationObserver,
  ResizeObserver: Observer,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
  requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
  cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
  localStorage: { getItem: (key) => stored.get(key), setItem: (key, value) => stored.set(key, String(value)), removeItem: (key) => stored.delete(key) },
  IS_REACT_ACT_ENVIRONMENT: false,
};
for (const [name, value] of Object.entries(globals)) {
  Object.defineProperty(global, name, { value, configurable: true, writable: true });
}
dom.window.ResizeObserver = Observer;
dom.window.Element.prototype.scrollIntoView = () => {};
// eslint-disable-next-line stacki/no-null -- Stubs the platform getContext, which answers null.
dom.window.HTMLCanvasElement.prototype.getContext = () => null;
dom.window.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE });

const React = require('react');
const { createRoot } = require('react-dom/client');
const model = require(bundle);

const tokensOf = (...names) => names.map((name) => ({ name }));

test('a combo is the regular classes in element order', () => {
  const card = tokensOf('tag:div', 'class:card', 'class:u-mb-4', 'attr:data-x');
  assert.equal(model.comboWithAdded('is-dark', card, []), '.card.is-dark', 'the utility stays out');
  assert.equal(model.comboWithAdded('u-hide', card, []), '.u-hide', 'a utility is styled alone');
  assert.equal(model.comboWithAdded('card', tokensOf('tag:div'), []), '.card', 'the first class is no combo');
  assert.equal(model.comboWithAdded('is-dark', card, ['card']), '.is-dark', "the instance's class stays out");
  assert.equal(model.comboWithAdded('is-dark', card, ['is-dark']), '.is-dark');
  assert.deepEqual(model.comboTokens(tokensOf('class:a', 'class:u-b', 'class:c', 'tag:div'), []), ['class:a', 'class:c']);
});

test('only a chain of classes has a last class to take off', () => {
  assert.equal(model.comboLastClass('.card.is-dark'), 'is-dark');
  assert.equal(model.comboLastClass('.a.b.c'), 'c');
  for (const text of [
    '.card',
    'div.card',
    '.card .is-dark',
    '.card.is-dark:hover',
    '.card.is-dark::before',
    '.a.b, .c.d',
    ':where(.a.b)',
    '.card[data-x]',
    '',
  ]) {
    assert.equal(model.comboLastClass(text), undefined, text);
  }
});

const CSS_INITIAL = '\n  .card {\n    color: red;\n  }\n';
const classesIn = (selector) => [...selector.matchAll(/\.([\w-]+)/g)].map((match) => match[1]);

let mounted = 0;

// Also after a failure: a mounted panel keeps the process alive.
const unmounts = [];
test.afterEach(() => {
  for (const unmount of unmounts.splice(0)) {
    unmount();
  }
});

// `scripted`: classes the rendered page has and the source does not, as a script adds them.
async function mountPanel(classes, css = CSS_INITIAL, scripted = []) {
  // A panel of its own per mount: its modules remember the last scan and view across mounts.
  mounted += 1;
  delete require.cache[bundle];
  const panel = require(bundle);
  const elementId = `n${mounted}-div`;
  const filePath = `/p${mounted}/src/pages/index.astro`;
  const page = { css, classes: [...classes] };
  const rendered = () => [...scripted, ...page.classes];
  const nodes = () => [
    { id: elementId, kind: 'element', name: 'div', props: { class: { type: 'string', value: page.classes.join(' ') } }, children: [] },
    { id: 'n9', kind: 'raw', name: 'style', props: { 'is:global': { type: 'bare' } }, inner: page.css },
  ];
  // The app's model reaches the panel on its next render, not inside the call.
  const publish = () => setTimeout(() => panel.setHost({ nodes: nodes(), renderedClasses: rendered() }), 0);
  dom.window.avb = {
    onCssChanged: () => () => {},
    listStyleFiles: async () => ({ files: [] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    listAssets: async () => ({ entries: [] }),
    readStyleFile: async () => ({ css: '' }),
    writeStyleFile: async () => ({ ok: true }),
  };
  panel.setCanvasFrame({
    postMessage: (message) => {
      if (message?.type !== 'avb:query') {
        return;
      }
      const matched = Object.fromEntries((message.selectors ?? []).map((text) => [text, classesIn(text).every((name) => rendered().includes(name))]));
      const identity = { tag: 'div', classes: rendered(), attributes: {} };
      setTimeout(() => panel.receiveCanvasReply({ id: message.id, found: true, identity, matched, computed: {}, computedProps: {} }), 5);
    },
  });
  panel.setHost({
    projectPath: `/p${mounted}`,
    selectedId: elementId,
    files: [],
    astroFiles: [],
    openFilePath: filePath,
    openFileKind: 'page',
    renderedClasses: rendered(),
    pathOf: () => undefined,
    nodes: nodes(),
    historyTick: 0,
    writeStyleNode: (_target, css) => {
      page.css = css;
      publish();
      return true;
    },
    addClass: async (name) => {
      page.classes.push(name);
      publish();
      return { tag: 'applied' };
    },
    removeClass: async (name) => {
      page.classes = page.classes.filter((entry) => entry !== name);
      publish();
      return { tag: 'applied' };
    },
  });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  unmounts.push(() => {
    root.unmount();
    container.remove();
  });
  root.render(React.createElement(panel.EmbedEditor));
  const active = () => activeSelector(container) || undefined;
  const setInput = (input, text) => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const key = (input, name) => input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true }));
  const field = () => container.querySelector('.embed-editor_selector-add');
  return {
    page,
    activeIs: (text) => waitFor({ what: `the styled selector to be ${text}`, read: active, until: (shown) => shown === text }),
    addClass: async (text) => {
      field().focus();
      setInput(field(), text);
      key(field(), 'Enter');
      field().blur();
    },
    backspace: async () => {
      field().focus();
      key(field(), 'Backspace');
    },
    setField: async (name, prop, value) => {
      const label = [...container.querySelectorAll('.u-field-label')].find((entry) => entry.textContent.trim() === name);
      assert.ok(label, `the ${name} row exists`);
      const input = (label.closest('.u-field-label-wrap') ?? label).parentElement.querySelector('input:not([type="hidden"])');
      input.focus();
      setInput(input, value);
      input.blur();
      await waitFor({ what: `${prop}: ${value} to reach the page`, read: () => page.css.includes(`${prop}: ${value}`), until: (done) => done });
    },
    // A class chip is left from its menu.
    deselect: async () => {
      container.querySelector('.embed-editor_selector-chip.is-active').click();
      const row = () => [...document.querySelectorAll('[role^="menuitem"]')].find((entry) => entry.textContent.includes('Show all styles'));
      await waitFor({ what: 'the class menu to open', read: row, until: (entry) => entry !== undefined });
      row().click();
    },
    toggle: () => [...container.querySelectorAll('.embed-editor_selector-filter')].find((entry) => entry.textContent === 'Separate classes'),
  };
}

// The declarations of the one rule whose selector is exactly `selector`.
function ruleBody(css, selector) {
  const bodies = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((match) => match[1].trim() === selector).map((match) => match[2]);
  assert.ok(bodies.length <= 1, `${selector} has one rule`);
  return bodies[0];
}

test('combos: a second class is styled as the combo, and the first class keeps its rule', async () => {
  model.saveSeparateClasses('off');
  const panel = await mountPanel(['card']);
  await panel.activeIs('.card');
  await panel.addClass('is-dark');
  await panel.activeIs('.card.is-dark');
  assert.deepEqual(panel.page.classes, ['card', 'is-dark']);
  await panel.setField('Letter spacing', 'letter-spacing', '3px');
  assert.match(ruleBody(panel.page.css, '.card.is-dark'), /letter-spacing: 3px/);
  assert.doesNotMatch(ruleBody(panel.page.css, '.card'), /letter-spacing/, 'other cards are untouched');
  assert.equal(ruleBody(panel.page.css, '.is-dark'), undefined);
  await panel.activeIs('.card.is-dark');
  await panel.backspace();
  await waitFor({ what: 'Backspace to take the combo class off', read: () => panel.page.classes.length === 1, until: (done) => done });
  assert.deepEqual(panel.page.classes, ['card']);
});

test('combos: an element that already has two classes starts on its combo, though only the first is styled', async () => {
  model.saveSeparateClasses('off');
  const panel = await mountPanel(['card', 'is-wide']);
  await panel.activeIs('.card.is-wide');
  await panel.setField('Letter spacing', 'letter-spacing', '4px');
  assert.match(ruleBody(panel.page.css, '.card.is-wide'), /letter-spacing: 4px/);
  assert.doesNotMatch(ruleBody(panel.page.css, '.card'), /letter-spacing/);
  // With nothing picked an edit still goes to the combo.
  await panel.activeIs('.card.is-wide');
  await panel.deselect();
  await panel.activeIs(undefined);
  await panel.setField('Text indent', 'text-indent', '6px');
  assert.match(ruleBody(panel.page.css, '.card.is-wide'), /text-indent: 6px/);
  assert.doesNotMatch(ruleBody(panel.page.css, '.card'), /text-indent/);
});

test('combos: a lone class with no styles yet is styled, not every element of its tag', async () => {
  const css = '\n  div {\n    color: red;\n  }\n';
  model.saveSeparateClasses('off');
  const panel = await mountPanel(['hero_title'], css);
  await panel.activeIs('.hero_title');
  await panel.setField('Letter spacing', 'letter-spacing', '5px');
  assert.match(ruleBody(panel.page.css, '.hero_title'), /letter-spacing: 5px/);
  assert.doesNotMatch(ruleBody(panel.page.css, 'div'), /letter-spacing/);
  // A component's zero-specificity base is its own selector, so it is still the start.
  const component = await mountPanel(['heading'], '\n  :where(.heading) {\n    color: red;\n  }\n');
  await component.activeIs(':where(.heading)');
});

test('combos: a class a script added joins no combo', async () => {
  model.saveSeparateClasses('off');
  const panel = await mountPanel(['card'], CSS_INITIAL, ['is-ready']);
  await panel.activeIs('.card');
  await panel.addClass('is-dark');
  await panel.activeIs('.card.is-dark');
});

test('separate: an edit with nothing picked goes to the class, never to every element of the tag', async () => {
  model.saveSeparateClasses('on');
  const panel = await mountPanel(['card']);
  await panel.activeIs('.card');
  await panel.deselect();
  await panel.activeIs(undefined);
  await panel.setField('Letter spacing', 'letter-spacing', '7px');
  assert.match(ruleBody(panel.page.css, '.card'), /letter-spacing: 7px/);
  assert.equal(ruleBody(panel.page.css, 'div'), undefined);
});

test('the default: a second class is styled as a combo, and the checkbox styles the next one alone', async () => {
  stored.clear();
  const panel = await mountPanel(['card']);
  await panel.activeIs('.card');
  await panel.addClass('is-dark');
  await panel.activeIs('.card.is-dark');
  panel.toggle().querySelector('input').click();
  await panel.addClass('is-tall');
  await panel.activeIs('.is-tall');
});

test('a typed combo puts its missing class on the element, with separate classes too', async () => {
  model.saveSeparateClasses('on');
  const panel = await mountPanel(['card']);
  await panel.activeIs('.card');
  await panel.addClass('.card.is-dark.is-tall');
  await panel.activeIs('.card.is-dark.is-tall');
  await waitFor({ what: 'both classes to land', read: () => panel.page.classes.length === 3, until: (done) => done });
  assert.deepEqual(panel.page.classes, ['card', 'is-dark', 'is-tall']);
  await panel.activeIs('.card.is-dark.is-tall');
});
