// Goal: a variable typed as `Color/light-100` is saved under a name CSS accepts, and that name alone says its group.
// Method: the pure functions of shared/properties/variableGroups.ts are asked directly. Names go typed text to custom
// property and back to a heading and a label; the negative space is names that state no group and text with no name.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrangeNames, groupedVariableName, sameGroupTitle, statedGroupOf } from '#dist/shared/properties/variableGroups.js';

test('a typed slash becomes two hyphens, and the name reads back as its group', () => {
  assert.equal(groupedVariableName('Color/light-100', []), '--color--light-100');
  assert.deepEqual(statedGroupOf('--color--light-100'), { prefix: '--color--', title: 'Color', label: 'light-100' });
  assert.equal(groupedVariableName('Base Color/Light 200', []), '--base-color--Light-200');
  assert.equal(statedGroupOf('--base-color--light-200')?.title, 'Base Color');
  assert.equal(groupedVariableName('Color/Base/100', []), '--color--base--100');
  assert.equal(statedGroupOf('--color--base--100')?.title, 'Color / Base');
});

test('a group already there is joined as it is spelled', () => {
  assert.equal(groupedVariableName('theme/ink', ['--Theme---paper']), '--Theme---ink');
  assert.equal(groupedVariableName('BASE color/ink', ['--base-color--paper']), '--base-color--ink');
});

test('no group: a leading slash, a plain name, and nothing after the slash', () => {
  assert.equal(groupedVariableName('/light-100', []), '--light-100');
  assert.equal(groupedVariableName('Color/', []), undefined);
  assert.equal(groupedVariableName(' / ', []), undefined);
  for (const name of ['--light-100', '--color', '--color--', '----x', '--']) {
    assert.equal(statedGroupOf(name), undefined, name);
  }
});

test('headings match whatever their case and spacing', () => {
  assert.ok(sameGroupTitle('Base Color', 'base-color'));
  assert.ok(sameGroupTitle('Color / Base', 'color/base'));
  assert.ok(!sameGroupTitle('Color', 'Base Color'));
});

test('one variable is enough for a stated group, and its rows are never taken for a shared prefix', () => {
  const names = ['--ink', '--color--light-100', '--button-text', '--button-border', '--space--s', '--color--dark-900'];
  assert.deepEqual(arrangeNames(names, new Set(names)), [
    { title: undefined, names: ['--ink'] },
    { title: 'Color', prefix: '--color--', names: ['--color--light-100', '--color--dark-900'] },
    { title: 'Space', prefix: '--space--', names: ['--space--s'] },
    { title: 'button', names: ['--button-text', '--button-border'] },
  ]);
});
