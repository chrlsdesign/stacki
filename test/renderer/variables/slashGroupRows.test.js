// Goal: typing, renaming and dragging in the Variables panel put a variable in the slash group that was meant.
// Method: the sheet's pure planning (variableRows.ts) is asked with the blocks the model sends: a comment heading's
// group, and a group its names state. Shadows read whole from a variable are checked at the end, as the layer parsers
// read and write them, with the picker's type filter beside them.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../helpers/rendererModule');
const rows = load('src/features/variables/variableRows.ts');
const box = load('src/features/style/model/boxShadow.ts');
const text = load('src/features/style/model/textShadow.ts');
const { varTypeAllowed } = load('src/features/style/sharedVars.ts');

const row = (name, label) => ({
  name,
  label,
  cells: [{ name, file: 'a.css', selector: ':root', column: '0', value: 'red', valueStart: 1, valueEnd: 4, line: 1 }],
});
const light = row('--light-100', 'light-100');
const base = { kind: 'rows', title: 'Base Color', titleStart: 10, titleEnd: 20, rows: [light, row('--base-color--mid', 'mid')] };
const color = { kind: 'rows', title: 'Color', prefix: '--color--', rows: [row('--color--ink', 'ink'), row('--color--paper', 'paper')] };
const blocks = [base, color];

test('a typed slash names the group, wherever it is typed', () => {
  assert.deepEqual(rows.typedGroupVariable(blocks, 'Color/red'), { name: '--color--red', after: color.rows[1] });
  assert.deepEqual(rows.typedGroupVariable(blocks, 'base color/dark'), { name: '--base-color--dark', after: base.rows[1] });
  assert.deepEqual(rows.typedGroupVariable(blocks, 'Space/s'), { name: '--space--s', after: undefined });
  assert.equal(rows.typedGroupVariable(blocks, 'plain'), undefined);
  assert.equal(rows.typedGroupVariable(blocks, 'Color/'), undefined);
});

test('a new name in a group keeps the group; in a mixed heading it is the whole name', () => {
  assert.equal(rows.stemOf(color), '--color--');
  assert.equal(rows.stemOf(base), '--');
});

test('renaming a row moves it only when a slash says so', () => {
  assert.deepEqual(rows.rowRenames(color, color.rows[0], 'black', blocks), [{ from: '--color--ink', to: '--color--black' }]);
  assert.deepEqual(rows.rowRenames(base, base.rows[1], 'middle', blocks), [{ from: '--base-color--mid', to: '--base-color--middle' }]);
  assert.deepEqual(rows.rowRenames(base, light, 'Color/light-100', blocks), [{ from: '--light-100', to: '--color--light-100' }]);
  assert.deepEqual(rows.rowRenames(color, color.rows[0], '/ink', blocks), [{ from: '--color--ink', to: '--ink' }]);
  assert.deepEqual(rows.rowRenames(color, color.rows[0], 'Color/', blocks), []);
});

test('renaming a heading renames the variables that carry it', () => {
  assert.deepEqual(rows.groupRenames(color.rows, 'Brand'), [
    { from: '--color--ink', to: '--brand--ink' },
    { from: '--color--paper', to: '--brand--paper' },
  ]);
  assert.deepEqual(rows.groupRenames(rows.rowsNamedForHeading(base), 'Neutral'), [{ from: '--base-color--mid', to: '--neutral--mid' }]);
});

test('a drop into a slash group, or out of one, changes the name; inside one it does not', () => {
  const { slots } = rows.buildSheetSlots(blocks);
  // The slots: heading, light, mid, end, heading, ink, paper, end.
  assert.deepEqual(rows.dropPlan(slots, 1, 6).renames, [{ from: '--light-100', to: '--color--light-100' }]);
  assert.deepEqual(rows.dropPlan(slots, 1, 7).renames, [{ from: '--light-100', to: '--color--light-100' }]);
  assert.deepEqual(rows.dropPlan(slots, 5, 1).renames, [{ from: '--color--ink', to: '--ink' }]);
  assert.deepEqual(rows.dropPlan(slots, 6, 5).renames, []);
  assert.deepEqual(rows.dropPlan(slots, 1, 3).renames, []);
});

test('a shadow read whole from a variable is written back as that variable', () => {
  const value = 'var(--shadow--card), 0px 1px 2px 0px red';
  const shadows = box.parseBoxShadows(value);
  assert.equal(shadows[0].variable, 'var(--shadow--card)');
  assert.equal(shadows[1].variable, undefined);
  assert.equal(box.serializeBoxShadows(shadows), value);
  assert.equal(box.boxShadowLabel(shadows[0]), 'shadow--card');
  assert.equal(text.serializeShadows(text.parseShadows('var(--glow, 0 0 1px red)')), 'var(--glow, 0 0 1px red)');
  // Taking the variable away leaves a shadow that can be edited.
  assert.equal(box.serializeBoxShadows([{ ...shadows[0], variable: undefined }]), '0px 2px 5px 0px rgba(0, 0, 0, 0.2)');
});

test('without a browser to ask, each written type goes to its own fields', () => {
  assert.ok(varTypeAllowed('transition-duration', 'Duration'));
  assert.ok(varTypeAllowed('animation-timing-function', 'Easing'));
  assert.ok(varTypeAllowed('box-shadow', 'Shadow'));
  assert.ok(varTypeAllowed('background-image', 'Gradient'));
  for (const type of ['Duration', 'Easing', 'Shadow', 'Gradient']) {
    assert.ok(!varTypeAllowed('gap', type), `gap takes no ${type}`);
    assert.ok(!varTypeAllowed('color', type), `color takes no ${type}`);
  }
  assert.ok(!varTypeAllowed('transition-duration', 'Size'));
});
