// Goal: renaming a class edits every place that is certainly the class, and nothing that only
// looks like it. Method: one text per kind of place, with the look-alikes beside it; the
// negative space matters most, because a wrong edit changes code nobody asked to change.
import assert from 'node:assert/strict';
import test from 'node:test';
import { mayStillName, renameClassIn } from '#dist/shared/engine/classRename.js';

const rename = { from: 'card', to: 'tile' };
const css = (text: string): string => renameClassIn(text, 'stylesheet', rename).text;
const markup = (text: string): string => renameClassIn(text, 'markup', rename).text;
const script = (text: string): string => renameClassIn(text, 'script', rename).text;

test('a stylesheet: every selector naming the class, in any place a selector is', () => {
  assert.equal(css('.card {} a.card:hover {} .hero > .card.is-dark::after {}'), '.tile {} a.tile:hover {} .hero > .tile.is-dark::after {}');
  assert.equal(css('@media (width < 40em) { .card { .title & {} } }\n:is(.card, .x) {}'), '@media (width < 40em) { .tile { .title & {} } }\n:is(.tile, .x) {}');
});

test('a stylesheet: longer names, comments, strings, urls and layer names stay', () => {
  for (const text of [
    '.card-title {}',
    '.card_x {}',
    '.my-card {}',
    '.cards {}',
    '.card\\:x {}',
    '/* .card */',
    '@import "x.card";',
    '@layer base.card;',
    'a { background: url(x.card) }',
    'a::after { content: ".card" }',
    '#card {}',
    'card {}',
  ]) {
    assert.equal(css(text), text);
  }
});

test('markup: class attributes, class:list and class expressions', () => {
  assert.equal(markup('<a class="btn card big">card</a>'), '<a class="btn tile big">card</a>');
  assert.equal(markup('<A class=\'card\' titleClass="card" />'), '<A class=\'tile\' titleClass="tile" />');
  assert.equal(
    markup("<a class:list={['card', { card: on, 'a card': x }, kind === 'card' && 'card']}>"),
    "<a class:list={['tile', { tile: on, 'a tile': x }, kind === 'card' && 'tile']}>",
  );
  assert.equal(markup('<a class={`card ${big ? "card" : ""} card-${size}`}>'), '<a class={`tile ${big ? "tile" : ""} card-${size}`}>');
  assert.equal(markup('<a className={clsx("card", { card })}>'), '<a className={clsx("tile", { tile: card })}>');
});

test('markup: other attributes and text stay', () => {
  for (const text of ['<A variant="card" />', '<p>class card</p>', '<a class="card-title">', '<a class={card}>', '<a data-class="x" id="card">']) {
    assert.equal(markup(text), text);
  }
});

test('markup: its own style block and script are renamed with it', () => {
  assert.equal(
    markup('<b class="card"></b><style>.card { gap: 1px }</style><script>document.querySelector(".card")</script>'),
    '<b class="tile"></b><style>.tile { gap: 1px }</style><script>document.querySelector(".tile")</script>',
  );
});

test('a script: classList, className and the selector lookups, and no other string', () => {
  assert.equal(script("el.classList.toggle('card', on); el.closest('.card > .x');"), "el.classList.toggle('tile', on); el.closest('.tile > .x');");
  assert.equal(script("el.className = 'a card';"), "el.className = 'a tile';");
  assert.equal(script("document.querySelectorAll<HTMLElement>('.card');"), "document.querySelectorAll<HTMLElement>('.tile');");
  const other = "const card = 'card'; gsap.to('.card', {});";
  assert.equal(script(other), other);
});

test('a name dashes make unfit for an object key is quoted', () => {
  assert.equal(renameClassIn('<a class:list={{ card: on }}>', 'markup', { from: 'card', to: 'card-big' }).text, "<a class:list={{ 'card-big': on }}>");
});

test('what is left that could mean the class is reported, a sentence is not', () => {
  assert.equal(mayStillName("gsap.to('.card', {})", 'card'), true);
  assert.equal(mayStillName("const kind = 'card'", 'card'), true);
  assert.equal(mayStillName('<img alt="A card on a table">', 'card'), false);
  assert.equal(mayStillName("gsap.to('.card-title')", 'card'), false);
});
