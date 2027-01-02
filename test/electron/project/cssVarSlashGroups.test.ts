// Goal: the Variables panel's model shows a group for names that state one, keeps comment headings as groups, and
// never writes a name the browser would drop.
// Method: a stylesheet in a temporary project is read, edited and renamed through the public functions of cssVars.ts,
// and its blocks are read back. Negative: a plain slash is refused, and the file stays as it was.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addVariable, readVariables, renameVariables } from '#dist/electron/project/cssVars.js';

function project(css: string): { readonly root: string; readonly file: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-slash-groups-'));
  const file = path.join(root, 'src', 'global.css');
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, css);
  return { root, file };
}

const blocksOf = (root: string): readonly (readonly [string | undefined, readonly string[]])[] =>
  (readVariables(root).files[0]?.groups[0]?.blocks ?? []).map((block) => [block.title, block.rows.map((row) => row.label)] as const);

test('one variable makes a group, drawn after the heading it is declared under', () => {
  const { root } = project(':root {\n  /* Sizes */\n  --gap: 1rem;\n  --color--light-100: #fff;\n  /* Other */\n  --z: 1;\n  --color--dark-900: #000;\n}\n');
  assert.deepEqual(blocksOf(root), [
    ['Sizes', ['gap']],
    ['Color', ['light-100', 'dark-900']],
    ['Other', ['z']],
  ]);
});

test('a comment heading with the same words is the group', () => {
  const { root } = project(':root {\n  /*Base Color*/\n  --light-100: #fff;\n  /* Other */\n  --z: 1;\n  --base-color--light-200: #eee;\n}\n');
  assert.deepEqual(blocksOf(root), [
    ['Base Color', ['light-100', 'light-200']],
    ['Other', ['z']],
  ]);
});

test('themes group the same way', () => {
  const { root } = project('.light {\n  --ink: #000;\n  --color--paper: #fff;\n}\n.dark {\n  --ink: #fff;\n  --color--paper: #000;\n}\n');
  assert.deepEqual(blocksOf(root), [
    [undefined, ['ink']],
    ['Color', ['paper']],
  ]);
});

test('a plain slash is never written, and a name that holds one can be renamed', () => {
  const css = ':root {\n  --ink: #000;\n  --Color/old: red;\n}\n';
  const { root, file } = project(css);
  const added = addVariable(root, { file: 'src/global.css', selector: ':root', name: '--Color/light' });
  assert.equal(added.ok, false);
  assert.match(added.error ?? '', /cannot be a variable name/);
  assert.equal(renameVariables(root, { renames: [{ from: '--ink', to: '--Color/ink' }] }).ok, false);
  assert.equal(fs.readFileSync(file, 'utf8'), css);
  assert.equal(renameVariables(root, { renames: [{ from: '--Color/old', to: '--color--old' }] }).ok, true);
  assert.match(fs.readFileSync(file, 'utf8'), /--color--old: red/);
});
