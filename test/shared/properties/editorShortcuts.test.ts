// Goal: the shortcut table and its rules hold together: every default key is written canonically and held by one
// shortcut, the rail's own table agrees with it, a person's stored keys are read entry by entry, and a press is told
// apart as their key, a default that does nothing now, or an ordinary key.
// Method: plain calls of the pure module, with a mistake of each kind beside the good input.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  chordAccelerator,
  chordFits,
  chordHolder,
  chordLabel,
  chordOfPress,
  defaultPress,
  EDITOR_SHORTCUTS,
  FIXED_SHORTCUTS,
  frameShortcutKeys,
  parseChord,
  parseCustomShortcuts,
  parseFrameShortcutKeys,
  pressMeaning,
} from '#dist/shared/properties/editorShortcuts.js';

const press = (
  key: string,
  code: string,
  held: { readonly metaKey?: boolean; readonly ctrlKey?: boolean; readonly altKey?: boolean; readonly shiftKey?: boolean } = {},
) => ({
  key,
  code,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...held,
});

test('every default key is canonical, fits its shortcut and belongs to it alone', () => {
  const seen = new Map<string, string>();
  for (const { id, keys } of EDITOR_SHORTCUTS) {
    for (const chord of keys) {
      assert.equal(parseChord(chord), chord, `${id}: ${chord}`);
      assert.ok(chordFits(id, chord), `${id}: ${chord} fits`);
      assert.equal(seen.get(chord), undefined, `${chord} is held once`);
      assert.ok(!FIXED_SHORTCUTS.includes(chord), `${chord} is not a fixed key`);
      seen.set(chord, id);
    }
    for (const platform of ['darwin', 'win32'] as const) {
      const first = defaultPress(id, platform);
      assert.equal(chordOfPress(first), keys[0], `${id}: the press handed to the listeners reads back`);
      assert.ok(!(platform === 'darwin' ? first.ctrlKey : first.metaKey), `${id}: the platform's own modifier`);
    }
  }
});

test('a fixed key is written canonically, so a press can match it', () => {
  for (const chord of FIXED_SHORTCUTS) {
    assert.equal(parseChord(chord), chord);
  }
});

test('labels follow the keyboard: glyphs on a Mac, words on Windows and Linux', () => {
  assert.equal(chordLabel('Mod+Alt+G', 'darwin'), '⌘⌥G');
  assert.equal(chordLabel('Mod+Alt+G', 'win32'), 'Ctrl+Alt+G');
  assert.equal(chordLabel('Alt+P', 'linux'), 'Alt+P');
  assert.equal(chordLabel('Mod+Comma', 'win32'), 'Ctrl+,');
  assert.equal(chordLabel('Alt+ArrowLeft', 'win32'), 'Alt+←');
  assert.equal(chordAccelerator('Mod+Shift+Slash'), 'CmdOrCtrl+Shift+/');
});

test('function keys and punctuation have names; a bare modifier has none', () => {
  assert.equal(chordOfPress(press('F5', 'F5')), 'F5');
  assert.equal(chordOfPress(press('?', 'Slash', { ctrlKey: true, shiftKey: true })), 'Mod+Shift+Slash');
  assert.equal(chordOfPress(press('Shift', 'ShiftLeft', { shiftKey: true })), undefined);
  assert.equal(chordOfPress(press('AudioVolumeUp', 'AudioVolumeUp')), undefined);
});

test('stored keys are read entry by entry: a bad one costs only itself', () => {
  const custom = parseCustomShortcuts({
    'panel.pages': 'Alt+W',
    'edit.undo': 'U', // Undo works while typing, so a bare letter is refused.
    'edit.duplicate': 'Mod+C', // Copy is fixed.
    'view.preview': 'Shift+Alt+P', // Not the canonical order.
    'panel.files': 'Alt+W', // Taken by Pages above.
    'panel.gone': 'Alt+1',
    'panel.cms': 7,
  });
  assert.deepEqual(custom, { 'panel.pages': 'Alt+W' });
  for (const wrong of [undefined, 'text', 3, []]) {
    assert.deepEqual(parseCustomShortcuts(wrong), {});
  }
});

test('a key is free, fixed, or held by the shortcut that answers to it now', () => {
  assert.deepEqual(chordHolder('Alt+P', 'panel.files', {}), { kind: 'shortcut', id: 'panel.pages' });
  assert.deepEqual(chordHolder('Alt+P', 'panel.files', { 'panel.pages': 'Alt+W' }), { kind: 'free' });
  assert.deepEqual(chordHolder('Alt+W', 'panel.files', { 'panel.pages': 'Alt+W' }), { kind: 'shortcut', id: 'panel.pages' });
  assert.deepEqual(chordHolder('Mod+V', 'panel.files', {}), { kind: 'fixed' });
  assert.deepEqual(chordHolder('Alt+P', 'panel.pages', {}), { kind: 'free' });
});

test('a press is the person’s key, a retired default, or ordinary; two shortcuts can trade keys', () => {
  const custom = { 'panel.pages': 'Alt+F', 'panel.files': 'Alt+P', 'edit.insert': 'Mod+I' };
  assert.deepEqual(pressMeaning(press('p', 'KeyP', { altKey: true }), custom), { kind: 'custom', id: 'panel.files' });
  assert.deepEqual(pressMeaning(press('f', 'KeyF', { altKey: true }), custom), { kind: 'custom', id: 'panel.pages' });
  assert.deepEqual(pressMeaning(press('k', 'KeyK', { ctrlKey: true }), custom), { kind: 'retired' });
  assert.deepEqual(pressMeaning(press('n', 'KeyN', { altKey: true }), custom), { kind: 'ordinary' });
});

test('a frame is told the page’s keys and the retired ones, and leaves out what it cannot read', () => {
  const keys = frameShortcutKeys({ 'panel.pages': 'Alt+W', 'edit.insert': 'Mod+I', 'project.pull': 'F9' });
  // The insert palette is a menu item: its accelerator works from inside a frame by itself.
  assert.deepEqual(keys.forward, [
    { chord: 'Alt+W', scope: 'outsideFields' },
    { chord: 'F9', scope: 'livePreview' },
  ]);
  assert.deepEqual(keys.retired, ['Alt+P', 'Mod+E', 'Mod+F', 'Mod+K', 'Alt+Shift+G']);
  assert.deepEqual(parseFrameShortcutKeys(JSON.parse(JSON.stringify(keys))), keys);
  assert.deepEqual(parseFrameShortcutKeys({ forward: [{ chord: 'nope', scope: 'anywhere' }, 4], retired: ['Alt+P', 1] }), { forward: [], retired: ['Alt+P'] });
  assert.deepEqual(parseFrameShortcutKeys(undefined), { forward: [], retired: [] });
});
