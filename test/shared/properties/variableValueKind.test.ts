// Goal: timing curves, times, shadows and gradients are told apart by how they are written, and nothing else is.
// Method: each kind's common spellings, then values near them that must stay undefined (a size, a padding pair, a
// border, a font). The panel's own kindOf is asked too, since a shadow written color first used to read as a color.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSS_COLOR_NAMES } from '#dist/shared/properties/cssColorNames.js';
import { variableValueKind } from '#dist/shared/properties/variableValueKind.js';
import { kindOf } from '#dist/electron/project/cssVarValues.js';

const WRITTEN = {
  easing: ['ease', 'ease-in-out', 'linear', 'step-end', 'cubic-bezier(0.16, 1, 0.3, 1)', 'steps(4, end)', 'linear(0, 0.5 20%, 1)'],
  duration: ['300ms', '0.6s', '.2s', '0s', '200ms, 0.4s', 'calc(300ms * 2)', 'max(0.2s, 100ms)'],
  gradient: ['linear-gradient(90deg, #f00, #00f)', 'repeating-conic-gradient(red, blue)', 'radial-gradient(circle, red, blue), url(a.png)'],
  shadow: ['0 8px 24px rgb(0 0 0 / 0.12)', '#0003 0 1px 2px', 'inset 0 1px 0 white', '0 1px 2px var(--shadow-color), 0 8px 24px -4px black', 'inset 0 0 1px'],
} as const;

test('each kind is read from its value, here and in the Variables panel', () => {
  for (const [kind, values] of Object.entries(WRITTEN)) {
    for (const value of values) {
      assert.equal(
        variableValueKind(value, (word) => CSS_COLOR_NAMES.has(word)),
        kind,
        value,
      );
      assert.equal(kindOf(value, value), kind, `panel: ${value}`);
    }
  }
});

test('values near them are left to the other types', () => {
  const others = ['4px 8px', '0 auto', '1px solid red', '#fff', 'red', '1rem', 'calc(100% - 1rem)', 'clamp(1rem, 2vw, 3rem)', '45deg', '0', '']; // prettier-ignore
  for (const value of [...others, 'none', 'Inter, sans-serif', '16 / 9', 'blur(12px)', 'var(--x)', '0 0 1s red', '200ms ease', '1px 1px 1px 1px 1px red']) {
    assert.equal(
      variableValueKind(value, (word) => CSS_COLOR_NAMES.has(word)),
      undefined,
      value,
    );
  }
  assert.equal(kindOf('#fff', '#fff'), 'color');
  assert.equal(kindOf('1rem', '1rem'), 'size');
});
