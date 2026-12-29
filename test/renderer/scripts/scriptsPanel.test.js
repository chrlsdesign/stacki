// Goal: the Scripts panel lists the project's scripts under their folders, opens the one picked, and gives the editor a
// place only while a script is open. The editor is one and the same whichever place it is drawn in: moving it into the
// panel and back keeps what it holds, because it owns the open file's unsaved text.
//
// Method: the real panel and the real FileEditorPlace, bundled with esbuild and mounted in jsdom, with a stand-in reader
// for the finds and a text field standing in for the code editor. The menu is opened and picked from as a person does.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');
const { JSDOM } = require('jsdom');
const { ROOT, repoPath } = require('../../helpers/sources.js');

const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/', pretendToBeVisual: true });
global.window = dom.window;
for (const name of ['document', 'navigator', 'HTMLElement', 'Element', 'Node', 'MutationObserver', 'getComputedStyle']) {
  Object.defineProperty(global, name, { value: dom.window[name], configurable: true, writable: true });
}
global.requestAnimationFrame = (callback) => setTimeout(callback, 0);
global.cancelAnimationFrame = clearTimeout;
global.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
dom.window.ResizeObserver = global.ResizeObserver;
dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;
dom.window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
global.IS_REACT_ACT_ENVIRONMENT = true;

const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const create = React.createElement;

let modules;
test.before(async () => {
  const outfile = repoPath('node_modules/.stacki-test/scripts-panel.cjs');
  fs.mkdirSync(path.dirname(outfile), { recursive: true });
  await esbuild.build({
    stdin: {
      contents: [
        `export { default as ScriptsPanel } from './src/features/scripts/ScriptsPanel';`,
        `export { FileEditorPlace, setFileEditorSlot } from './src/features/files/FileEditorPlace';`,
      ].join('\n'),
      resolveDir: ROOT,
      loader: 'ts',
    },
    outfile,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
    loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty' },
    logLevel: 'silent',
  });
  modules = require(outfile);
});

const placeEditor = (element) => modules.setFileEditorSlot(element ?? undefined);

// The app around the panel: the canvas's editor always, the panel only while its tab is open.
async function mount(context, { project, readScripts, uses = {} }) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const picked = [];
  const readers = new Map();
  // One reader a page, as the app keeps one, so a render on its own reads nothing again.
  const readerOf = (page) => readers.get(page) ?? readers.set(page, async () => uses[page] ?? { paths: [] }).get(page);
  const readProject = async () => {
    const paths = await readScripts();
    return paths === undefined ? undefined : { paths };
  };
  const onClose = () => picked.push('closed');
  const onPick = (picking) => picked.push(picking);
  const render = ({ open, openPath, page = 'src/pages/index.astro', unsaved = false }) =>
    act(async () => {
      root.render(
        create(
          React.Fragment,
          undefined,
          create('div', { id: 'canvas', key: 'canvas' }, create(modules.FileEditorPlace, undefined, create('input', { id: 'code' }))),
          open
            ? create(modules.ScriptsPanel, {
                key: 'panel',
                projectPath: project,
                readScripts: readProject,
                openPath,
                page,
                readPageScripts: readerOf(page),
                unsaved,
                onPick,
                onClose,
                editorRef: placeEditor,
              })
            : undefined,
        ),
      );
    });
  context.after(async () => {
    await act(async () => root.unmount());
    host.remove();
  });
  return { host, picked, render };
}

const code = () => document.getElementById('code');
const press = (element) => act(async () => element.click());

test('the menu lists each folder over its scripts, and a pick opens the script', async (context) => {
  const readScripts = async () => ['src/utils/slots.ts', 'src/scripts/motion.js', 'astro.config.mjs'];
  const { host, picked, render } = await mount(context, { project: '/menu', readScripts });
  await render({ open: true, openPath: undefined });
  await press(host.querySelector('.dd-trigger'));
  const list = document.querySelector('.scripts-menu .dd-list');
  const lines = [...list.querySelectorAll('.dd-group-label, .dd-option')].map((line) => line.textContent);
  assert.deepEqual(lines, ['scripts', 'motion.js', 'utils', 'slots.ts', 'Project folder', 'astro.config.mjs']);
  await press([...list.querySelectorAll('.dd-option')].find((option) => option.textContent === 'slots.ts'));
  assert.deepEqual(picked, ['src/utils/slots.ts']);
});

test('the open script is named by folder and file, and the editor keeps its text from place to place', async (context) => {
  const { host, render } = await mount(context, { project: '/place', readScripts: async () => ['src/scripts/motion.js'] });
  await render({ open: false });
  const editor = code();
  editor.value = 'unsaved';
  assert.ok(host.querySelector('#canvas').contains(editor), 'the editor starts over the canvas');
  await render({ open: true, openPath: 'src/scripts/motion.js' });
  assert.equal(host.querySelector('.dd-label').textContent, 'scripts/motion.js');
  assert.ok(host.querySelector('.scripts-editor').contains(code()), 'the panel holds the editor');
  await render({ open: false });
  assert.ok(host.querySelector('#canvas').contains(code()), 'closing the panel sends the editor back');
  assert.equal(code(), editor, 'it is the same editor');
  assert.equal(code().value, 'unsaved');
});

test('a file that is not a script stays out of the panel', async (context) => {
  const { host, render } = await mount(context, { project: '/other', readScripts: async () => ['src/a.js'] });
  await render({ open: true, openPath: 'README.md' });
  assert.equal(host.querySelectorAll('.scripts-editor').length, 0);
  assert.ok(host.querySelector('#canvas').contains(code()));
  assert.equal(host.querySelector('.dd-label').textContent, 'Choose a script');
});

test('a project without scripts says so, and one that cannot be read offers to try again', async (context) => {
  const empty = await mount(context, { project: '/empty', readScripts: async () => [] });
  await empty.render({ open: true, openPath: undefined });
  assert.equal(empty.host.querySelector('.ui-empty-state-title').textContent, 'No scripts yet');
  assert.equal(empty.host.querySelector('.dd-trigger').disabled, true);

  let answer;
  const failing = await mount(context, { project: '/failing', readScripts: async () => answer });
  await failing.render({ open: true, openPath: undefined });
  assert.equal(failing.host.querySelector('.ui-empty-state-title').textContent, 'Couldn’t read the project’s scripts');
  answer = ['src/a.js'];
  await press(failing.host.querySelector('.ui-empty-state button'));
  assert.equal(failing.host.querySelector('.ui-empty-state-title').textContent, 'This page doesn’t load any script files');
});

const HOME = 'src/pages/index.astro';
const ABOUT = 'src/pages/about.astro';
// Imports a helper to build itself, and loads no script file in the browser.
const HELPERS = 'src/pages/helpers.astro';
const MOTION = 'src/scripts/motion.js';
const SLOTS = 'src/utils/slots.ts';
const ABOUT_SCRIPT = 'src/scripts/about.js';
const site = (project) => ({
  project,
  readScripts: async () => [MOTION, ABOUT_SCRIPT, SLOTS],
  uses: {
    [HOME]: { paths: [MOTION, SLOTS], main: MOTION },
    [ABOUT]: { paths: [ABOUT_SCRIPT, SLOTS], main: ABOUT_SCRIPT },
    [HELPERS]: { paths: [SLOTS] },
  },
});

test('the panel opens the page’s main script by itself, and lists the page’s scripts first, the open one marked', async (context) => {
  const { host, picked, render } = await mount(context, site('/used'));
  await render({ open: true, page: HOME });
  assert.deepEqual(picked, [MOTION]);
  await render({ open: true, page: HOME, openPath: MOTION });
  await press(host.querySelector('.dd-trigger'));
  const lines = [...document.querySelectorAll('.scripts-menu .dd-group-label, .scripts-menu .dd-option')].map((line) => line.textContent);
  assert.deepEqual(lines, [
    'Currently used by page',
    'scripts/motion.jsEditing',
    'utils/slots.ts',
    'scripts',
    'about.js',
    'motion.jsEditing',
    'utils',
    'slots.ts',
  ]);
});

test('a script the panel opened follows the page; one the person picked, or the new page uses too, stays', async (context) => {
  const { host, picked, render } = await mount(context, site('/follow'));
  await render({ open: true, page: HOME });
  await render({ open: true, page: HOME, openPath: MOTION });
  await render({ open: true, page: ABOUT, openPath: MOTION });
  assert.deepEqual(picked, [MOTION, ABOUT_SCRIPT], 'the main script of the new page');
  await render({ open: true, page: ABOUT, openPath: ABOUT_SCRIPT });
  await press(host.querySelector('.dd-trigger'));
  await press([...document.querySelectorAll('.scripts-menu .dd-option')].find((option) => option.textContent === 'utils/slots.ts'));
  await render({ open: true, page: ABOUT, openPath: SLOTS });
  await render({ open: true, page: HOME, openPath: SLOTS });
  await press(host.querySelector('.dd-trigger'));
  await press([...document.querySelectorAll('.scripts-menu .dd-option')].find((option) => option.textContent === 'about.js'));
  await render({ open: true, page: HOME, openPath: ABOUT_SCRIPT });
  assert.deepEqual(picked, [MOTION, ABOUT_SCRIPT, SLOTS, ABOUT_SCRIPT], 'nothing opens over the person’s own pick');
});

test('unsaved text is never put away for the page’s script', async (context) => {
  const { host, picked, render } = await mount(context, site('/unsaved'));
  await render({ open: true, page: HOME, openPath: 'README.md', unsaved: true });
  assert.deepEqual(picked, []);
  assert.equal(host.querySelector('.ui-empty-state-title').textContent, 'Choose a script above to edit it here');
  await render({ open: true, page: HOME, openPath: 'README.md', unsaved: false });
  assert.deepEqual(picked, [MOTION], 'a file with nothing to lose gives way');
});

test('a page that loads no script file in the browser starts empty, its helpers still listed', async (context) => {
  const { host, picked, render } = await mount(context, site('/helpers'));
  await render({ open: true, page: HELPERS });
  assert.deepEqual(picked, []);
  assert.equal(host.querySelector('.ui-empty-state-title').textContent, 'Choose a script above to edit it here');
  await press(host.querySelector('.dd-trigger'));
  assert.equal(document.querySelector('.scripts-menu .dd-option').textContent, 'utils/slots.ts', 'under "Currently used by page"');
});

test('going to a page without a script closes the one the panel opened, never one the person picked', async (context) => {
  const { host, picked, render } = await mount(context, site('/leave'));
  await render({ open: true, page: HOME });
  await render({ open: true, page: HOME, openPath: MOTION });
  await render({ open: true, page: HELPERS, openPath: MOTION });
  assert.deepEqual(picked, [MOTION, 'closed']);
  await render({ open: true, page: HELPERS });
  await press(host.querySelector('.dd-trigger'));
  await press([...document.querySelectorAll('.scripts-menu .dd-option')].find((option) => option.textContent === 'motion.js'));
  await render({ open: true, page: HELPERS, openPath: MOTION });
  await render({ open: true, page: 'src/pages/none.astro', openPath: MOTION });
  assert.deepEqual(picked, [MOTION, 'closed', MOTION], 'their own pick stays');
});
