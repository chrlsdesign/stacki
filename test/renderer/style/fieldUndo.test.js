// ⌘Z and ⇧⌘Z while the caret is in a Style panel value field.
//
//   node test/renderer/style/fieldUndo.test.js
//
// Goal: the shortcut undoes the style, not the letters typed. An inherited value typed over goes back
// to having no declaration in the picked class, redo brings the declaration back, each committed value
// is its own step, and a field that was only clicked into writes nothing when it is left.
//
// Method: the real EmbedEditor is mounted in jsdom over a host like Desktop's. The stylesheet is a file
// in memory, written after a delay, so an undo that did not wait for the save would take the wrong step.
// The canvas answers from that file. `stepHistory` runs the entries the panel recorded, as the app's own
// undo does. Nothing waits a fixed time: a field that must write nothing is followed by an edit elsewhere,
// and the file then holds that edit alone. The fixture is never a real project.

const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { ROOT, repoPath } = require('../../helpers/sources.js');
const { waitFor, waitForSteady } = require('../../helpers/waitFor.js');

const PAGE = '/p/src/pages/index.astro';
const SIZE = 240;
const SAVE_MS = 40; // Long enough that an undo pressed at once meets a save still under way.
const PROPS = ['letter-spacing', 'text-indent'];
// `.plate` is the picked class, and `.wide` gives the element the letter spacing it shows.
const CSS_INITIAL = '.plate { color: red; }\n.wide { letter-spacing: 0.3em; }\n';

let environment;

// The panel, its host setter and a jsdom window, set up once for the file.
async function panelEnvironment() {
  if (environment) {
    return environment;
  }
  const esbuild = require('esbuild');
  const buildDirectory = repoPath('node_modules/.stacki-test');
  fs.mkdirSync(buildDirectory, { recursive: true });
  const bundlePath = path.join(buildDirectory, 'field-undo.bundle.js');
  await esbuild.build({
    stdin: {
      contents: `export { default as EmbedEditor } from './src/features/style/EmbedEditor'\nexport { setHost } from './src/features/style/model/host'\nexport { setCanvasFrame, receiveCanvasReply } from './src/editor/canvasQuery'`,
      resolveDir: ROOT,
      loader: 'tsx',
    },
    outfile: bundlePath,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react-dom/client'],
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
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
    Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver,
    ResizeObserver: Observer,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: false,
  };
  // Node defines navigator as a getter, so each global is defined, not assigned.
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(global, name, { value, configurable: true, writable: true });
  }
  dom.window.ResizeObserver = Observer;
  dom.window.Element.prototype.scrollIntoView = function () {};
  // eslint-disable-next-line stacki/no-null -- Stubs the platform getContext, which answers null.
  dom.window.HTMLCanvasElement.prototype.getContext = () => null;
  dom.window.Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: SIZE, bottom: SIZE, width: SIZE, height: SIZE });
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  environment = { dom, React, createRoot, bundlePath };
  return environment;
}

// What one class declares for a property, or undefined.
function declared(css, className, prop) {
  const rule = new RegExp(`\\.${className}\\s*\\{([^}]*)\\}`).exec(css);
  return rule ? new RegExp(`(?:^|;|\\s)${prop}\\s*:\\s*([^;]+)`).exec(rule[1])?.[1].trim() : undefined;
}

async function mountPanel() {
  const { dom, React, createRoot, bundlePath } = await panelEnvironment();
  // The panel's modules remember the last scan. Loaded afresh, a case never starts from the file of the one before.
  delete require.cache[bundlePath];
  const { EmbedEditor, setHost, setCanvasFrame, receiveCanvasReply } = require(bundlePath);
  const disk = { css: CSS_INITIAL };
  const opening = { reads: 0, asked: 0, answered: 0 };
  const history = { past: [], future: [] };
  const sheet = { rel: 'src/styles/site.css', name: 'site.css', path: '/p/src/styles/site.css', size: 100 };
  const step = async (direction) => {
    const [from, to] = direction === 'undo' ? [history.past, history.future] : [history.future, history.past];
    const entry = from.pop();
    assert.ok(entry, `there is a step to ${direction}`);
    await entry[direction]();
    to.push(entry); // Once it has run: `steps` below waits on this.
  };
  dom.window.avb = {
    onCssChanged: () => () => {},
    listStyleFiles: async () => ({ files: [sheet] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    listAssets: async () => ({ entries: [] }),
    readStyleFile: async () => {
      opening.reads += 1;
      return { css: disk.css };
    },
    writeStyleFile: ({ css }) =>
      new Promise((resolve) => {
        setTimeout(() => {
          disk.css = css;
          resolve({ ok: true });
        }, SAVE_MS);
      }),
  };
  setCanvasFrame({
    postMessage: (message) => {
      if (message?.type !== 'avb:query') {
        return;
      }
      opening.asked += 1;
      const matches = new Set(['.plate', '.wide', 'div']);
      const reply = {
        id: message.id,
        found: true,
        identity: { tag: 'div', classes: ['plate', 'wide'], attributes: {} },
        matched: Object.fromEntries((message.selectors ?? []).map((selector) => [selector, matches.has(selector)])),
        computed: {},
        computedProps: Object.fromEntries(PROPS.map((prop) => [prop, declared(disk.css, 'plate', prop) ?? declared(disk.css, 'wide', prop) ?? ''])),
      };
      setTimeout(() => {
        opening.answered += 1;
        receiveCanvasReply(reply);
      }, 0);
    },
  });
  setHost({
    projectPath: '/p',
    selectedId: 'n1',
    files: [sheet],
    astroFiles: [],
    openFilePath: PAGE,
    openFileKind: 'page',
    renderedClasses: ['plate', 'wide'],
    pathOf: (id) => id,
    nodes: [{ id: 'n1', kind: 'element', name: 'div', props: { class: { type: 'string', value: 'plate wide' } }, children: [] }],
    recordUndo: (entry) => {
      history.past.push(entry);
      history.future.length = 0;
    },
    stepHistory: step,
  });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  root.render(React.createElement(EmbedEditor));

  const field = (prop) => container.querySelector(`input[data-prop="${prop}"]`);
  const type = (prop, text) => {
    const input = field(prop);
    input.focus();
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(input, text);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  };
  const press = (prop, key, init = {}) => field(prop).dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
  const file = (prop, value) =>
    waitFor({ what: `.plate declares ${prop}: ${value}`, read: () => declared(disk.css, 'plate', prop), until: (found) => found === value });
  // The steps the app holds. An undo can show in the field before it has run, so a case waits for the step itself.
  const steps = (past, future) =>
    waitFor({
      what: `${past} steps to undo and ${future} to redo`,
      read: () => [history.past.length, history.future.length],
      until: (found) => found[0] === past && found[1] === future,
    });
  const shows = (prop, text) => waitFor({ what: `the ${prop} field shows "${text}"`, read: () => field(prop)?.value, until: (found) => found === text });
  await shows('letter-spacing', '0.3em');
  // The panel reads its stylesheet more than once as it opens, and shows one read until the canvas has answered for
  // the next. An edit in that moment goes to the copy being replaced. No hand is that quick, so a case starts once
  // the reads and the canvas's answers have stopped.
  await waitForSteady({
    what: 'the panel has finished opening',
    read: () => [opening.reads, opening.asked, opening.answered, container.innerHTML.length],
    until: ([reads, asked, answered]) => reads > 0 && answered > 0 && asked === answered,
  });
  return {
    disk,
    field,
    type,
    enter: (prop) => press(prop, 'Enter'),
    undo: (prop) => press(prop, 'z', { metaKey: true }),
    redo: (prop) => press(prop, 'z', { metaKey: true, shiftKey: true }),
    file,
    shows,
    steps,
    unmount: () => {
      root.unmount();
      container.remove();
    },
  };
}

// An edit to another property. Once it is in the file, any write a field asked for before it is there too.
async function editElsewhere(panel) {
  panel.type('text-indent', '5px');
  panel.enter('text-indent');
  await panel.file('text-indent', '5px');
}

test('undo in the field takes a typed-over inherited value back to no declaration, and redo returns it', async (context) => {
  const panel = await mountPanel();
  context.after(panel.unmount);
  panel.type('letter-spacing', '0.1em');
  panel.undo('letter-spacing');
  await panel.steps(0, 1); // The whole edit is one step, taken back.
  await panel.file('letter-spacing', undefined);
  await panel.shows('letter-spacing', '0.3em');
  assert.equal(document.activeElement, panel.field('letter-spacing'), 'the caret stays in the field');
  panel.redo('letter-spacing');
  await panel.steps(1, 0);
  await panel.file('letter-spacing', '0.1em');
  await panel.shows('letter-spacing', '0.1em');
  panel.undo('letter-spacing');
  await panel.steps(0, 1);
  await panel.file('letter-spacing', undefined);
  await panel.shows('letter-spacing', '0.3em');
  panel.field('letter-spacing').blur();
  await editElsewhere(panel);
  assert.equal(declared(panel.disk.css, 'plate', 'letter-spacing'), undefined, 'leaving the field does not write the inherited text');
});

test('each entered value is a step, and two presses in a row take two', async (context) => {
  const panel = await mountPanel();
  context.after(panel.unmount);
  panel.type('letter-spacing', '0.1em');
  panel.enter('letter-spacing');
  await panel.steps(1, 0);
  await panel.shows('letter-spacing', '0.1em');
  panel.type('letter-spacing', '0.2em');
  panel.enter('letter-spacing');
  await panel.steps(2, 0);
  await panel.file('letter-spacing', '0.2em');
  panel.undo('letter-spacing');
  await panel.steps(1, 1);
  await panel.file('letter-spacing', '0.1em');
  await panel.shows('letter-spacing', '0.1em');
  panel.redo('letter-spacing');
  await panel.steps(2, 0);
  await panel.shows('letter-spacing', '0.2em');
  panel.undo('letter-spacing');
  panel.undo('letter-spacing');
  await panel.steps(0, 2);
  await panel.file('letter-spacing', undefined);
  await panel.shows('letter-spacing', '0.3em');
});

test('typing after an undo is a new edit with its own step', async (context) => {
  const panel = await mountPanel();
  context.after(panel.unmount);
  panel.type('letter-spacing', '0.1em');
  panel.undo('letter-spacing');
  await panel.steps(0, 1);
  await panel.shows('letter-spacing', '0.3em');
  panel.type('letter-spacing', '0.4em');
  panel.field('letter-spacing').blur();
  await panel.steps(1, 0);
  await panel.file('letter-spacing', '0.4em');
});

test('a field that was only clicked into writes nothing when it is left', async (context) => {
  const panel = await mountPanel();
  context.after(panel.unmount);
  panel.field('letter-spacing').focus();
  panel.field('letter-spacing').blur();
  await editElsewhere(panel);
  assert.equal(declared(panel.disk.css, 'plate', 'letter-spacing'), undefined);
  await panel.steps(1, 0); // Only the other edit is a step.
});

test("undo after erasing another rule's value puts the text back and takes no other step", async (context) => {
  const panel = await mountPanel();
  context.after(panel.unmount);
  await editElsewhere(panel);
  panel.type('letter-spacing', '');
  panel.undo('letter-spacing');
  await panel.shows('letter-spacing', '0.3em');
  panel.type('text-indent', '6px');
  panel.enter('text-indent');
  await panel.file('text-indent', '6px');
  await panel.steps(2, 0); // The earlier text-indent step was not undone.
  assert.equal(declared(panel.disk.css, 'plate', 'letter-spacing'), undefined);
});

test.after(() => setTimeout(() => process.exit(0), 100));
