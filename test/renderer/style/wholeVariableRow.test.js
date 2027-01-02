// Goal: the Variable row of a shadow's or background layer's editor reads as empty until a variable is picked, and as
// that variable after. Its placeholder was once an example `var()`, which the field drew as a picked variable.
// Method: the row is rendered to markup with and without a value, and the markup is read for a variable chip.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { buildSync } = require('esbuild');
const { repoPath } = require('../../helpers/sources.js');

// The row, React and its renderer go in one bundle: two copies of React refuse each other's hooks.
function loadRow() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stacki-whole-variable-row-'));
  try {
    const outfile = path.join(directory, 'row.cjs');
    const contents = `export { WholeVariableRow } from './src/features/style/WholeVariableRow.tsx';
export { createElement } from 'react';
export { renderToStaticMarkup } from 'react-dom/server';`;
    buildSync({ stdin: { contents, resolveDir: repoPath('.') }, outfile, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent' });
    return require(outfile);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

const { WholeVariableRow, createElement, renderToStaticMarkup } = loadRow();

const CHIP = /embed-editor_(?:varchip|token)|>\s*name\s*</;
const markupOf = (value) => renderToStaticMarkup(createElement(WholeVariableRow, { value, prop: 'box-shadow', busy: false, onChange: () => {} }));

test('an empty row shows no variable, a picked one shows its name', () => {
  const empty = markupOf(undefined);
  assert.doesNotMatch(empty, /var\(/);
  assert.doesNotMatch(empty, CHIP);
  assert.match(markupOf('var(--card)'), /card/);
});
