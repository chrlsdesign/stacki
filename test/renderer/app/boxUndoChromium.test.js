// Goal: undo and redo in a text box give back only what was typed for the thing that is chosen now. Words typed for the
// last element, CMS item or content entry never land in the next one, however often undo and redo are pressed; what was
// just typed still goes and comes back, and the box keeps its caret while its value is saved.
//
//   node test/renderer/app/boxUndoChromium.test.js
//
// Method: run under the Electron binary, because the typing history is Chromium's: one for the whole window, whose steps
// name the text box they were typed in. A harness mounts the real Settings panel, CMS form and content form over data
// held in the page. The probe types `aaa` for the first thing and `bbb` for the second with real key events, then asks
// for undo and redo as the app's menu does (`webContents.undo()`), and reads both values as they would be saved.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const { repoPath } = require('../../helpers/sources.js');
const { jsLiteral } = require('../../helpers/codeLiteral.js');
const { runElectronProbe } = require('../../helpers/electronProbe.js');

const MARKER = 'BOX-UNDO:';
const directory = repoPath('node_modules/.stacki-test/box-undo');

const HARNESS = `
import React from 'react';
import { createRoot } from 'react-dom/client';
import PropsPanel from ${jsLiteral(repoPath('src/features/props/PropsPanel.tsx'))};
import CmsView from ${jsLiteral(repoPath('src/features/cms/CmsView.tsx'))};
import ContentView from ${jsLiteral(repoPath('src/features/content/ContentView.tsx'))};

const noop = () => {};
const PANEL = {
  slotOptions: [], takesSlotText: false, tagOptions: [], projectClasses: [], layouts: [], bindContext: {}, filePath: '/site/src/pages/index.astro',
  onSetProps: noop, onRenameProp: noop, onSetContent: noop, onSetInline: noop, onOpenCode: noop, onSetComment: noop,
};
let root;
const draw = (element) => {
  root ??= createRoot(document.getElementById('root'));
  root.render(element);
};
const start = () => {
  root?.unmount();
  root = undefined;
};
const text = (value) => ({ type: 'string', value });

// Two instances of one component, whose boxes are the same ones on both; \`page\` puts the second on another page, at the same path.
function settings(prop, options = {}) {
  start();
  const props = [{}, {}];
  let chosen = 0;
  const render = () => draw(React.createElement(PropsPanel, {
    ...PANEL,
    ...(options.page === undefined || chosen === 0 ? {} : { filePath: options.page }),
    allowAttrs: true,
    schema: [{ name: 'placeholder', type: 'string', optional: true }],
    node: { id: options.page === undefined ? 'n' + chosen : 'n0', kind: 'component', name: 'Input', props: props[chosen], children: undefined },
    onSetProp: (name, value) => {
      props[chosen] = { ...props[chosen], [name]: value };
      render();
    },
  }));
  render();
  return {
    choose: (index) => { chosen = index; render(); },
    box: () => document.querySelector('[data-prop-name="' + prop + '"]')?.closest('.props-field')?.querySelector('input, textarea'),
    values: () => props.map((entry) => entry[prop]?.value ?? ''),
  };
}

function comments() {
  start();
  const values = ['', ''];
  let chosen = 0;
  const render = () => draw(React.createElement(PropsPanel, {
    ...PANEL,
    node: { id: 'n' + chosen, kind: 'comment', value: values[chosen] },
    onSetText: (value) => { values[chosen] = value; render(); },
  }));
  render();
  return { choose: (index) => { chosen = index; render(); }, box: () => document.querySelector('.props-field textarea'), values: () => [...values] };
}

function bridge() {
  let items = [{ title: '' }, { title: '' }];
  const entries = ['one', 'two'].map((id) => ({ id, file: 'src/content/posts/' + id + '.json', format: 'json', locator: [], data: { title: '' }, title: id }));
  window.avb = {
    readCms: async () => ({ data: items }),
    cmsMeta: async () => ({ meta: {} }),
    writeCms: async (payload) => { items = payload.data; return { ok: true }; },
    contentEntries: async () => ({
      entries, readOnly: false,
      collection: { name: 'posts', editable: true, schema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } },
    }),
    validateContentEntry: async () => ({ issues: [] }),
    writeContentEntry: async ({ entry, edits }) => {
      const found = entries.find((candidate) => candidate.file === entry.file);
      for (const edit of edits) { found.data = { ...found.data, [edit.path[0]]: edit.value }; }
      return { ok: true, changed: true };
    },
    onCmsChanged: () => noop,
  };
  return { items: () => items, entries: () => entries };
}
const formView = (element, values) => {
  start();
  draw(element);
  return {
    choose: (index) => document.querySelectorAll('.cms-item')[index].click(),
    box: () => document.querySelector('.cms-detail-body .cms-field input'),
    values,
  };
};
window.cases = {
  placeholder: () => settings('placeholder'),
  id: () => settings('id'),
  anotherPage: () => settings('placeholder', { page: '/site/src/pages/about.astro' }),
  comment: comments,
  cmsItem: () => {
    const held = bridge();
    return formView(React.createElement(CmsView, { project: { path: '/site' }, rel: 'data/posts.json', showToast: noop }), () => held.items().map((item) => item.title));
  },
  contentEntry: () => {
    const held = bridge();
    return formView(React.createElement(ContentView, { project: { path: '/site' }, name: 'posts', hidden: false }), () => held.entries().map((entry) => entry.data.title));
  },
};
`;

const PROBE = `
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const { waitFor } = require(${jsLiteral(repoPath('test/helpers/waitFor.js'))});
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: false, width: 700, height: 900, webPreferences: { backgroundThrottling: false, offscreen: true } });
  const contents = window.webContents;
  await window.loadFile(path.join(__dirname, 'index.html'));
  contents.focus();
  const read = (code) => contents.executeJavaScript(code);
  const values = () => read('current.values()');
  const reach = (what, wanted) => waitFor({ what, read: values, until: (now) => JSON.stringify(now) === JSON.stringify(wanted) });
  const type = async (letters) => {
    await waitFor({ what: 'the box', read: () => read('current.box() !== undefined && current.box() !== null'), until: Boolean });
    await read('window.typedIn = current.box(); typedIn.focus(); typedIn.value.length');
    for (const keyCode of letters) {
      contents.sendInputEvent({ type: 'keyDown', keyCode });
      contents.sendInputEvent({ type: 'char', keyCode });
      contents.sendInputEvent({ type: 'keyUp', keyCode });
    }
  };
  // As many presses as asked, one right after another; answered once the page has had two frames to draw the last.
  const press = async (step, times) => {
    for (let index = 0; index < times; index += 1) {
      contents[step]();
      await read('new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
    }
    return read('current.box().value');
  };
  const results = {};
  for (const name of await read('Object.keys(cases)')) {
    const seen = {};
    await read('window.current = cases[' + JSON.stringify(name) + '](); true');
    await type('aaa');
    await reach(name + ': the first is saved', ['aaa', '']);
    await read('typedIn.blur(); current.choose(1); true');
    await waitFor({ what: name + ': the second is shown', read: () => read('current.box()?.value'), until: (value) => value === '' });
    await type('bbb');
    await reach(name + ': the second is saved', ['aaa', 'bbb']);
    seen.keepsCaret = await read('document.activeElement === typedIn && typedIn.isConnected');
    seen.undoOnce = await press('undo', 1);
    seen.undoMore = await press('undo', 3);
    seen.redo = await press('redo', 5);
    await reach(name + ': both are as typed', ['aaa', 'bbb']).catch(() => undefined);
    seen.saved = await values();
    results[name] = seen;
  }
  process.stdout.write(${jsLiteral(MARKER)} + JSON.stringify(results) + '\\n');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
`;

test('undo and redo never carry words from one element, item or entry to the next', () => {
  fs.mkdirSync(directory, { recursive: true });
  const entry = path.join(directory, 'entry.jsx');
  fs.writeFileSync(entry, HARNESS);
  buildSync({
    entryPoints: [entry],
    outfile: path.join(directory, 'bundle.js'),
    bundle: true,
    format: 'iife',
    jsx: 'automatic',
    loader: { '.css': 'empty', '.svg': 'text', '.png': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"development"' },
    logLevel: 'silent',
  });
  fs.writeFileSync(path.join(directory, 'index.html'), '<!doctype html><meta charset="utf-8"><div id="root"></div><script src="bundle.js"></script>');
  const probe = path.join(directory, 'probe.js');
  fs.writeFileSync(probe, PROBE);
  const environment = { ...process.env };
  delete environment.ELECTRON_RUN_AS_NODE;
  const run = runElectronProbe(require('electron'), [probe], { env: environment });
  const line = String(run.stdout)
    .split('\n')
    .find((candidate) => candidate.startsWith(MARKER));
  assert.ok(line !== undefined, `the probe reported nothing: ${run.stdout}\n${run.stderr}`);
  const results = JSON.parse(line.slice(MARKER.length));
  assert.deepEqual(Object.keys(results), ['placeholder', 'id', 'anotherPage', 'comment', 'cmsItem', 'contentEntry']);
  for (const [name, seen] of Object.entries(results)) {
    const { undoOnce, ...rest } = seen;
    // One step is a run of letters in a plain box and a letter in a box that grows as it is typed in.
    assert.ok(['', 'b', 'bb'].includes(undoOnce), `${name}: one undo takes back what was just typed, not ${JSON.stringify(undoOnce)}`);
    assert.deepEqual(rest, { keepsCaret: true, undoMore: '', redo: 'bbb', saved: ['aaa', 'bbb'] }, name);
  }
});
