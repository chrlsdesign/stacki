// Goal: an edit made with no selector picked styles the element, not every element of its tag.
// Desktop has no Webflow class styles, so the panel's "first applied class" was never found and
// the edit went to the tag: a size set on `<h1 class="hero_title">` restyled every h1 on the site.
// Method: the pure pick, over the token lists the panel builds from a snapshot.
const test = require('node:test');
const assert = require('node:assert/strict');
const { snapshotTokens, unpickedEditSelector } = require('../../helpers/rendererModule')('src/features/style/model/elementTokens.ts');

const pickFor = (tag, classes) => unpickedEditSelector(snapshotTokens({ tag, classes, classList: classes, attributes: {} }));

test('an unpicked edit goes to the first regular class, and to the tag only without one', () => {
  assert.equal(pickFor('h1', ['hero_title']), '.hero_title');
  assert.equal(pickFor('div', ['card', 'is-dark']), '.card');
  assert.equal(pickFor('p', ['u-text-center', 'hero_copy']), '.hero_copy', 'a utility is passed over');
  assert.equal(pickFor('p', ['u-text-center']), 'p');
  assert.equal(pickFor('section', []), 'section');
  assert.equal(pickFor(undefined, ['card']), '.card', 'an instance has no tag of its own');
  assert.equal(pickFor(undefined, []), undefined);
});
