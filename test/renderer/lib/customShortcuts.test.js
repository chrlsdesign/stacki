// Goal: a person's own key does what the default did, everywhere the default did, and the default then does nothing:
// outside a field, in a field, from a menu that used the key itself, and for two shortcuts that traded keys. Tooltip
// labels name the key in force, and the words in messages follow the keyboard. The rail's table and the shared one agree.
// Method: jsdom with the real listener (shortcutKeys.ts), the real store over localStorage, and stand-in listeners on
// the document and the window that record the presses they are handed, as the app's own listeners sit there.
const assert = require('node:assert/strict');
const { test, beforeEach } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { JSDOM } = require('jsdom');
const { repoPath } = require('../../helpers/sources.js');

const dom = new JSDOM('<!doctype html><body><input id="field"><button id="button"></button><div id="menu" tabindex="0"></div></body>', {
  url: 'http://localhost/',
});
for (const name of ['window', 'document', 'localStorage', 'KeyboardEvent', 'HTMLElement', 'Element']) {
  globalThis[name] = name === 'window' ? dom.window : dom.window[name];
}
dom.window.avb = { platform: 'win32' };

const directory = repoPath('node_modules/.stacki-test/custom-shortcuts');
fs.mkdirSync(directory, { recursive: true });
const bundle = path.join(directory, 'custom-shortcuts.cjs');
buildSync({
  stdin: {
    contents: [
      "export * from './src/lib/shortcuts/shortcutStore';",
      "export { installShortcutKeys } from './src/lib/shortcuts/shortcutKeys';",
      "export { platformKeyText } from './src/lib/shortcuts/platformKeyText';",
      "export { RAIL_SHORTCUTS, PREVIEW_SHORTCUT, PULL_SHORTCUT, shortcutOf } from './src/app/railShortcuts';",
      "export { EDITOR_SHORTCUTS } from './shared/properties/editorShortcuts';",
      "export { shortcutLabel, deleteKeyLabel } from './src/lib/shortcutLabel';",
      "export { ENGLISH } from './src/lib/i18n/localeContext';",
    ].join('\n'),
    resolveDir: repoPath('.'),
    loader: 'ts',
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
  external: ['react', 'react-dom', 'react/jsx-runtime'],
});
const app = require(bundle);

app.installShortcutKeys();
const heard = [];
const record = (event) => {
  heard.push([event.ctrlKey && 'Ctrl', event.altKey && 'Alt', event.shiftKey && 'Shift', event.key].filter(Boolean).join('+'));
  event.preventDefault();
};
dom.window.document.addEventListener('keydown', record);

const press = (id, init) => {
  heard.length = 0;
  const event = new dom.window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  (id === undefined ? dom.window.document.body : dom.window.document.getElementById(id)).dispatchEvent(event);
  return { heard: [...heard], prevented: event.defaultPrevented };
};
const ALT_PAGES = { key: 'p', code: 'KeyP', altKey: true };
const ALT_OWN = { key: 'w', code: 'KeyW', altKey: true };

beforeEach(() => app.resetCustomShortcuts());

test('with no keys of their own, every press reaches the app as it is', () => {
  assert.deepEqual(press(undefined, ALT_PAGES), { heard: ['Alt+p'], prevented: true });
});

test('the person’s key arrives as the default one, and the default goes no further', () => {
  app.setCustomShortcut('panel.pages', 'Alt+W');
  assert.deepEqual(press('button', ALT_OWN), { heard: ['Alt+p'], prevented: true });
  assert.deepEqual(press(undefined, ALT_PAGES), { heard: [], prevented: false });
  app.setCustomShortcut('panel.pages', undefined);
  assert.deepEqual(press(undefined, ALT_PAGES).heard, ['Alt+p']);
  assert.deepEqual(press(undefined, ALT_OWN).heard, ['Alt+w']);
});

test('in a field, a panel key types; a key that works while typing still works; AltGr types', () => {
  app.setCustomShortcut('panel.pages', 'Alt+W');
  app.setCustomShortcut('view.terminal', 'Mod+Alt+E');
  assert.deepEqual(press('field', ALT_OWN), { heard: [], prevented: false });
  assert.deepEqual(press('field', { key: 'e', code: 'KeyE', ctrlKey: true, altKey: true }), { heard: ['Ctrl+j'], prevented: true });
  assert.deepEqual(press('field', { key: '€', code: 'KeyE', ctrlKey: true, altKey: true, modifierAltGraph: true }), { heard: [], prevented: false });
});

test('two shortcuts can trade keys', () => {
  app.setCustomShortcut('panel.pages', 'Alt+W');
  app.setCustomShortcut('panel.files', 'Alt+P');
  app.setCustomShortcut('panel.pages', 'Alt+F');
  assert.deepEqual(press(undefined, ALT_PAGES).heard, ['Alt+f']);
  assert.deepEqual(press(undefined, { key: 'f', code: 'KeyF', altKey: true }).heard, ['Alt+p']);
});

test('a menu or list that used the key keeps it', () => {
  app.setCustomShortcut('panel.properties', 'Q');
  dom.window.document.getElementById('menu').addEventListener('keydown', (event) => event.preventDefault(), { once: true });
  assert.deepEqual(press('menu', { key: 'q', code: 'KeyQ' }).heard, []);
  assert.deepEqual(press('menu', { key: 'q', code: 'KeyQ' }).heard, ['k']);
});

test('a menu item’s key is left for the menu, unprevented, and never read as another shortcut’s old default', () => {
  app.setCustomShortcut('edit.duplicate', 'Mod+U');
  app.setCustomShortcut('edit.undo', 'Mod+D');
  assert.deepEqual(press(undefined, { key: 'd', code: 'KeyD', ctrlKey: true }), { heard: [], prevented: false });
  assert.deepEqual(press(undefined, { key: 'z', code: 'KeyZ', ctrlKey: true }), { heard: [], prevented: false });
});

test('labels name the key in force; words in messages follow the keyboard', () => {
  assert.equal(app.shortcutOf('pages'), 'Alt+P');
  assert.equal(app.shortcutLabel('A', 'primary-alt', 'darwin'), '⌘⌥A');
  app.setCustomShortcut('panel.pages', 'Alt+W');
  app.setCustomShortcut('edit.wrapLink', 'Mod+Shift+L');
  assert.equal(app.shortcutOf('pages'), 'Alt+W');
  assert.equal(app.shortcutLabel('A', 'primary-alt', 'darwin'), '⌘⇧L');
  assert.equal(app.shortcutLabel('F', 'primary', 'win32'), 'Ctrl+F', 'the chat’s find is not the insert palette’s to rename');
  assert.equal(app.deleteKeyLabel('darwin'), '⌫');
  assert.equal(app.deleteKeyLabel('win32'), 'Del');
  assert.equal(app.platformKeyText('⌥-click', 'win32'), 'Alt-click');
  assert.equal(app.platformKeyText('⇧ by 10, ⌥ by 0.1', 'linux'), 'Shift by 10, Alt by 0.1');
  assert.equal(app.platformKeyText('Save (⌘ Enter).', 'win32'), 'Save (Ctrl+Enter).');
  assert.equal(app.platformKeyText('⌥←', 'darwin'), '⌥←');
  assert.equal(app.ENGLISH.translate('style.spacingEditor.optionClick'), 'Alt + click');
});

test('unreadable storage means the default keys', () => {
  dom.window.localStorage.setItem(app.SHORTCUTS_KEY, '{not json');
  assert.deepEqual(app.customShortcuts(), {});
});

test('the rail’s table and the shared one name the same keys', () => {
  const chord = (shortcut) => `${shortcut.alt ? 'Alt+' : ''}${shortcut.shift ? 'Shift+' : ''}${shortcut.letter.toUpperCase()}`;
  const shared = Object.fromEntries(app.EDITOR_SHORTCUTS.map((entry) => [entry.id, entry.keys[0]]));
  for (const shortcut of app.RAIL_SHORTCUTS) {
    assert.equal(shared[`panel.${shortcut.action}`], chord(shortcut), shortcut.action);
  }
  assert.equal(app.EDITOR_SHORTCUTS.filter((entry) => entry.id.startsWith('panel.')).length, app.RAIL_SHORTCUTS.length);
  assert.equal(shared['view.preview'], chord(app.PREVIEW_SHORTCUT));
  assert.equal(shared['project.pull'], chord(app.PULL_SHORTCUT));
});
