// Goal: one picked color becomes a light-to-dark scale of the chosen length, and the picked color stays one of its shades,
// untouched.
// Method: the pure model (src/features/variables/colorShades.ts) is loaded alone. Each property is checked over colors
// that go wrong in naive scales (a strong blue, a neon yellow-green, gray, white, black, a see-through red), and every
// step count people ask for, plus both ends of the allowed range. Bad step texts and bad colors are refused as absent.
const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('../../helpers/rendererModule');
const { colorShades, parseShadeSteps, SHADE_STEPS_MAX, SHADE_STEPS_MIN } = load('src/features/variables/colorShades.ts');

const COLORS = ['#3b82f6', '#c6fb50', '#808080', '#ffffff', '#000000', '#ff000080', 'rgb(31, 29, 30)'];
const shadesOf = (color, steps, numbering = 'hundreds') => colorShades(color, { steps, numbering });
// The relative luminance of a shade, from its own text.
const luminance = (value) => {
  const channels = value.startsWith('#') ? [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16)) : value.match(/\d+/g).map(Number);
  const [red, green, blue] = channels.map((channel) => (channel / 255 <= 0.04045 ? channel / 255 / 12.92 : ((channel / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

test('a scale has the chosen number of shades, numbered either way', () => {
  assert.deepEqual(
    shadesOf('#3b82f6', 5).map((shade) => shade.number),
    ['100', '200', '300', '400', '500'],
  );
  assert.deepEqual(
    shadesOf('#3b82f6', 9, 'ones').map((shade) => shade.number),
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
  );
  assert.equal(shadesOf('#3b82f6', SHADE_STEPS_MAX).length, SHADE_STEPS_MAX);
});

test('the picked color is exactly one of the shades, written as it was picked', () => {
  for (const color of COLORS) {
    for (const steps of [SHADE_STEPS_MIN, 5, 9, 12]) {
      const picked = shadesOf(color, steps).filter((shade) => shade.picked);
      assert.deepEqual(
        picked.map((shade) => shade.value),
        [color],
        `${color} in ${steps} steps`,
      );
    }
  }
});

test('every shade is darker than the one before it', () => {
  for (const color of COLORS) {
    for (const steps of [SHADE_STEPS_MIN, 5, 9, 12]) {
      const levels = shadesOf(color, steps).map((shade) => luminance(shade.value));
      levels.slice(1).forEach((level, index) => assert.ok(level < levels[index], `${color} in ${steps} steps, after step ${index + 1}`));
    }
  }
});

test('gray stays gray, and transparency carries to every shade', () => {
  for (const { value } of shadesOf('#808080', 9)) {
    assert.match(value, /^#(..)\1\1$/);
  }
  for (const { value } of shadesOf('#ff000080', 9)) {
    assert.match(value, /^#[0-9a-f]{6}80$/);
  }
});

test('what is not a color, or not a step count, is absent', () => {
  assert.equal(shadesOf('blurple', 9), undefined);
  assert.equal(shadesOf('', 9), undefined);
  for (const text of ['', '1', '0', '-5', '2.5', '9 steps', '1e2', String(SHADE_STEPS_MAX + 1)]) {
    assert.equal(parseShadeSteps(text), undefined, text);
  }
  assert.equal(parseShadeSteps(' 9 '), 9);
  assert.equal(parseShadeSteps(String(SHADE_STEPS_MIN)), SHADE_STEPS_MIN);
  assert.throws(() => shadesOf('#3b82f6', 1), /a scale has two shades or more/);
});
