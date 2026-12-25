// Goal: a value written for a breakpoint shows at that breakpoint, whatever order the breakpoints and
// the base were styled in, and a value written for one breakpoint never takes over a stronger one.
// `@media` adds no specificity, so this is only about where the writers put each block.
// Method: the panel's writers (createRuleInQuery, createRuleAtRoot) run on parsed regions. What wins at
// a width is read from the written stylesheet itself: the last declaration for the selector whose query
// holds there, as the cascade resolves one selector. The bytes are compared where layout matters. The
// negative space: a block in the right place is reused, and no rule that exists is ever moved.
const test = require('node:test');
const assert = require('node:assert/strict');
const loadModule = require('../../helpers/rendererModule');

const { createRuleAtRoot, createRuleInQuery, ensureQueryBlock } = loadModule('src/features/style/model/css.ts');
const { parseRegion, regionText } = loadModule('src/features/style/model/cssRegions.ts');
const { queryWidthMatch } = loadModule('src/features/style/model/queryWidth.ts');

const parsed = (css) => parseRegion({ start: 0, end: css.length, css, root: undefined });
const value = (text) => ({ value: text, important: false });
const TABLET = '@media (width < 48rem)';
const PHONE = '@media (width < 30rem)';
const DESKTOP_WIDTH = 1440;
const TABLET_WIDTH = 700;
const PHONE_WIDTH = 400;

function winner(region, selector, prop, width) {
  let won;
  region.root.walkDecls(prop, (declaration) => {
    if (declaration.parent.selector !== selector) {
      return;
    }
    const query = declaration.parent.parent;
    if (query.type === 'atrule' && query.name === 'media' && queryWidthMatch(`@media ${query.params}`, width, 16).kind !== 'match') {
      return;
    }
    won = declaration.value;
  });
  return won;
}

const write = {
  base: (region, text) => createRuleAtRoot(region, '.card', 'gap', value(text)),
  tablet: (region, text) => createRuleInQuery(region, TABLET, '.card', 'gap', value(text)),
  phone: (region, text) => createRuleInQuery(region, PHONE, '.card', 'gap', value(text)),
};

const ORDERS = [
  ['base', 'tablet', 'phone'],
  ['base', 'phone', 'tablet'],
  ['tablet', 'base', 'phone'],
  ['tablet', 'phone', 'base'],
  ['phone', 'base', 'tablet'],
  ['phone', 'tablet', 'base'],
];

test('every order of styling gives each breakpoint its own value', () => {
  for (const order of ORDERS) {
    const region = parsed('.other { color: red; }\n');
    for (const step of order) {
      assert.equal(write[step](region, step), true);
    }
    const css = regionText(region);
    assert.equal(winner(region, '.card', 'gap', DESKTOP_WIDTH), 'base', `${order}: desktop\n${css}`);
    assert.equal(winner(region, '.card', 'gap', TABLET_WIDTH), 'tablet', `${order}: tablet\n${css}`);
    assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), 'phone', `${order}: phone\n${css}`);
  }
});

test('mobile-first queries are ordered the other way: the larger lower bound comes last', () => {
  const region = parsed('.card { gap: 1rem; }\n');
  createRuleInQuery(region, '@media (width >= 64rem)', '.card', 'gap', value('laptop'));
  createRuleInQuery(region, '@media (width >= 48rem)', '.card', 'gap', value('tablet'));
  assert.equal(winner(region, '.card', 'gap', DESKTOP_WIDTH), 'laptop');
  assert.equal(winner(region, '.card', 'gap', 800), 'tablet');
  assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), '1rem');
});

test("a class whose base rule comes after another class's block gets a block of its own below it", () => {
  const region = parsed('.first { gap: 1rem; }\n@media (width < 30rem) {\n  .first { gap: 2rem; }\n}\n.card { gap: 3rem; }\n');
  write.phone(region, 'phone');
  assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), 'phone');
  assert.equal(winner(region, '.first', 'gap', PHONE_WIDTH), '2rem', 'the other class is untouched');
  write.phone(region, 'again');
  assert.equal((regionText(region).match(/@media/g) ?? []).length, 2, 'the next value joins that block');
  assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), 'again');
});

test('a block that is already in the right place is reused', () => {
  const region = parsed('.first { gap: 1rem; }\n.card { gap: 3rem; }\n@media (width < 30rem) {\n  .first { gap: 2rem; }\n}\n');
  write.phone(region, 'phone');
  assert.equal((regionText(region).match(/@media/g) ?? []).length, 1);
  assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), 'phone');
});

test('a selector list and a reordered compound count as the selector', () => {
  const list = parsed(`${PHONE} { .first { gap: 1rem; } }\n.first, .card { gap: 3rem; }\n`);
  write.phone(list, 'phone');
  assert.equal((regionText(list).match(/@media/g) ?? []).length, 2);
  const compound = parsed(`${PHONE} { .x { gap: 1rem; } }\n.b.a { gap: 3rem; }\n`);
  createRuleInQuery(compound, PHONE, '.a.b', 'gap', value('phone'));
  assert.equal((regionText(compound).match(/@media/g) ?? []).length, 2);
});

test('an empty block added from the dropdown is moved into place, not left behind', () => {
  const region = parsed('.card { gap: 1rem; }\n');
  write.phone(region, 'phone');
  ensureQueryBlock(region, TABLET);
  write.tablet(region, 'tablet');
  assert.equal((regionText(region).match(/@media \(width < 48rem\)/g) ?? []).length, 1);
  assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), 'phone');
  assert.equal(winner(region, '.card', 'gap', TABLET_WIDTH), 'tablet');
});

test('a block inserted between rules is laid out like its neighbours, and a comment stays with its rule', () => {
  const region = parsed('.card {\n  gap: 1rem;\n}\n\n/* phones */\n@media (width < 30rem) {\n  .card {\n    gap: 2rem;\n  }\n}\n');
  write.tablet(region, '3rem');
  assert.equal(
    regionText(region),
    '.card {\n  gap: 1rem;\n}\n\n@media (width < 48rem) {\n  .card {\n    gap: 3rem;\n  }\n}\n\n/* phones */\n@media (width < 30rem) {\n  .card {\n    gap: 2rem;\n  }\n}\n',
  );
});

test('a new base rule goes above the first breakpoint, at the top of the file too', () => {
  const region = parsed('@media (width < 30rem) {\n  .card {\n    gap: 2rem;\n  }\n}\n');
  write.base(region, '1rem');
  assert.equal(regionText(region), '.card {\n  gap: 1rem;\n}\n@media (width < 30rem) {\n  .card {\n    gap: 2rem;\n  }\n}\n');
});

test('inside a @layer the same order holds, and the rule stays in the layer', () => {
  const region = parsed('@layer components {\n  @media (width < 30rem) {\n    .card {\n      gap: 2rem;\n    }\n  }\n}\n');
  createRuleAtRoot(region, '.card', 'gap', value('1rem'), [{ name: 'layer', params: 'components' }]);
  assert.equal(
    regionText(region),
    '@layer components {\n  .card {\n    gap: 1rem;\n  }\n  @media (width < 30rem) {\n    .card {\n      gap: 2rem;\n    }\n  }\n}\n',
  );
  assert.equal(region.root.nodes.length, 1);
});

test('a narrower-screen value wins over an overlapping mobile-first query, whichever is written first', () => {
  const lower = '@media (width >= 30rem)';
  for (const order of [
    [lower, TABLET],
    [TABLET, lower],
  ]) {
    const region = parsed('.card { gap: 1rem; }\n');
    for (const query of order) {
      createRuleInQuery(region, query, '.card', 'gap', value(query === TABLET ? 'tablet' : 'up'));
    }
    assert.equal(winner(region, '.card', 'gap', TABLET_WIDTH), 'tablet', order.join(' then '));
    assert.equal(winner(region, '.card', 'gap', DESKTOP_WIDTH), 'up');
    assert.equal(winner(region, '.card', 'gap', PHONE_WIDTH), 'tablet');
  }
});
