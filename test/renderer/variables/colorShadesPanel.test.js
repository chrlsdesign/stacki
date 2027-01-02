// Goal: from the Variables panel, one color and a step count become that many variables in one group, in one undo step,
// and a name already taken writes nothing at all.
// Method: the real VariablesView is bundled and mounted in jsdom over a throwaway stylesheet, with the real main-process
// reader and writer (electron/project/cssVars) behind it, so the file on disk is what is asserted. The dialog is opened
// the two ways a person can, filled in, and submitted; each wait polls the state it needs. The pure plan
// (shadePlan.ts) is checked alone for the cases the sheet does not reach easily: modes, and names CSS cannot hold.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('esbuild');
const { JSDOM } = require('jsdom');
const cssVars = require('#dist/electron/project/cssVars.js');
const load = require('../../helpers/rendererModule');
const { repoPath } = require('../../helpers/sources.js');
const { waitFor } = require('../../helpers/waitFor.js');

const STYLESHEET = ':root {\n  --color--brand: #3b82f6;\n  --gap: 1rem;\n}\n';

const cellOf = (name, selector = ':root') => ({ name, selector, file: 'tokens.css', column: selector, value: 'red', valueStart: 1, valueEnd: 4, line: 1 });
const rowOf = (name, ...selectors) => ({ name, label: name.slice(2), cells: (selectors.length ? selectors : [':root']).map((each) => cellOf(name, each)) });
const shades = [
  { number: '1', value: '#eeeeee', picked: false },
  { number: '2', value: '#111111', picked: true },
];

test('the plan: a scale follows the variable it came from, in every mode, and refuses names it cannot write', () => {
  const { planShades, shadesNameOf } = load('src/features/variables/shadePlan.ts');
  const blocks = [{ kind: 'rows', title: undefined, rows: [rowOf('--brand', '.light', '.dark'), rowOf('--gap')] }];
  const plan = planShades({ blocks, typed: 'Color/brand', shades, from: '--brand' });
  assert.ok(plan.ok);
  assert.deepEqual(
    plan.value.map(({ selector, name, after }) => [selector, name, after]),
    [
      ['.light', '--color--brand-1', '--brand'],
      ['.light', '--color--brand-2', '--color--brand-1'],
      ['.dark', '--color--brand-1', '--brand'],
      ['.dark', '--color--brand-2', '--color--brand-1'],
    ],
  );
  for (const typed of ['Color/', 'a;b', 'Color/a{b']) {
    assert.deepEqual(planShades({ blocks, typed, shades }), { ok: false, error: { kind: 'badName', name: typed } });
  }
  const taken = [{ kind: 'rows', title: undefined, rows: [rowOf('--color--brand-2')] }];
  assert.deepEqual(planShades({ blocks: taken, typed: 'color/brand', shades }), { ok: false, error: { kind: 'taken', name: '--color--brand-2' } });
  assert.equal(shadesNameOf('--brand'), 'Color/brand');
  assert.equal(shadesNameOf('--color-brand'), 'Color/brand');
  assert.equal(shadesNameOf('--theme--base--ink'), 'Theme/Base/ink');
});

test('the panel: shades are written, undone in one step, and never half-written', async (context) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-shades-'));
  context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'src', 'tokens.css');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, STYLESHEET);
  const bundle = path.join(repoPath('node_modules/.stacki-test'), 'color-shades-panel.bundle.js');
  fs.mkdirSync(path.dirname(bundle), { recursive: true });
  await build({
    entryPoints: [repoPath('src/features/variables/VariablesView.tsx')],
    outfile: bundle,
    bundle: true,
    format: 'cjs',
    platform: 'node',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    logLevel: 'silent',
  });
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
  require('../../helpers/popupDom').installPopupDOM(dom.window);
  const { window } = dom;
  const { document } = window;
  Object.assign(global, { window, document, IS_REACT_ACT_ENVIRONMENT: true });
  for (const name of ['Element', 'HTMLElement', 'Node', 'HTMLInputElement']) {
    global[name] = window[name];
  }
  Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true });
  let writes = 0;
  window.avb = {
    cssVariables: async () => cssVars.readVariables(directory),
    addCssVariables: async ({ adds }) => {
      writes += 1;
      return adds.map((add) => cssVars.addVariable(directory, add)).find((result) => !result.ok) ?? { ok: true };
    },
    onCssChanged: () => () => {},
    listStyleFiles: async () => ({ files: [{ path: file, rel: 'src/tokens.css', name: 'tokens.css' }] }),
    listAstroStyleFiles: async () => ({ files: [] }),
    readStyleFile: async (target) => ({ ok: true, css: fs.readFileSync(target, 'utf8') }),
    writeStyleFile: async ({ filePath, css }) => {
      fs.writeFileSync(filePath, css);
      return { ok: true };
    },
  };
  const React = require('react');
  const { createRoot } = require('react-dom/client');
  const { act } = React;
  const VariablesView = require(bundle).default;
  const commands = [];
  const toasts = [];
  const root = createRoot(document.getElementById('root'));
  context.after(() => act(async () => root.unmount()));
  await act(async () => {
    root.render(
      React.createElement(VariablesView, {
        project: { path: directory },
        selected: { file: 'src/tokens.css', index: 0 },
        showToast: (message) => toasts.push(message),
        onRecordUndo: (command) => commands.push(command),
      }),
    );
  });
  // Each poll is an act of its own: React draws what was queued only when an act ends.
  const until = (what, condition) =>
    waitFor({
      what,
      read: async () => {
        await act(async () => {});
        return Boolean(condition());
      },
      until: (held) => held,
    });
  const dialog = () => document.querySelector('.shades-dialog');
  const click = (element) => act(async () => element.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  const type = (selector, text) =>
    act(async () => {
      const input = dialog().querySelector(selector);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, text);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
  const submit = () =>
    act(async () =>
      dialog()
        .querySelector('form')
        .dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })),
    );

  // From the color's own row: its color and its name are filled in. A size offers no shades.
  await until('the rows', () => document.querySelector('.vars-shades'));
  assert.equal(document.querySelectorAll('.vars-shades').length, 1);
  await click(document.querySelector('.vars-shades'));
  await until('the dialog', dialog);
  const [color, name, steps] = dialog().querySelectorAll('.shades-field input');
  assert.deepEqual([color.value, name.value, steps.value], ['#3b82f6', 'Color/brand', '9']);
  assert.equal(dialog().querySelectorAll('.shades-chip').length, 9);

  await type('input[type="number"]', '1');
  await submit();
  assert.equal(writes, 0, 'a step count that makes no scale writes nothing');
  await type('input[type="number"]', '5');
  assert.equal(dialog().querySelectorAll('.shades-chip').length, 5);
  await submit();
  await until('the write', () => commands.length === 1);
  const written = fs.readFileSync(file, 'utf8');
  assert.deepEqual(written.match(/--[\w-]+: .*;/g), [
    '--color--brand: #3b82f6;',
    '--color--brand-100: #f0f6ff;',
    '--color--brand-200: #96beff;',
    '--color--brand-300: #3b82f6;',
    '--color--brand-400: #1e4e9b;',
    '--color--brand-500: #061f49;',
    '--gap: 1rem;',
  ]);
  await until('the dialog to close', () => !dialog());

  // From the header: the same name is taken now, so nothing is written and the dialog stays with what was typed.
  await until('the new rows', () => document.querySelectorAll('.vars-shades').length === 6);
  await click(document.querySelector('.vars-shades-open'));
  await until('the dialog again', dialog);
  await submit();
  await until('the refusal', () => toasts.length === 1);
  assert.match(toasts[0], /--color--brand-100 already exists/);
  assert.ok(dialog());
  assert.equal(writes, 1);

  await act(async () => commands[0].undo());
  assert.equal(fs.readFileSync(file, 'utf8'), STYLESHEET, 'one undo takes the whole scale back');
  await act(async () => commands[0].redo());
  assert.equal(fs.readFileSync(file, 'utf8'), written);
});
