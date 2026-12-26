// Combo classes, the way Webflow has them: a class added to an element that already
// has one is styled as the pair. Adding `is-dark` to a `.card` edits
// `.card.is-dark`, so the change shows on dark cards and on no other `.card` or
// `.is-dark`.
//
// The default. "Separate classes" (toolPreferences.ts) turns it off: a new class is
// then styled alone, for every element that has it, and the panel starts on the
// element's first class (elementTokens.ts).
//
// Two kinds of class never join a combo:
//   - a utility (`u-text-center`): it is one meaning shared by many elements;
//   - a class the element's own source does not name (selectedUnwrittenClasses): one a
//     script adds (`is-ready`), one an expression computes, or one a component instance
//     passed in, which is the page's while the classes beside it are the component's.
// Pure: it reads class tokens and writes nothing.

import { assert } from '../../../../shared/core/assert';
import type { ClassToken } from '../components/ClassPicker';
import { isUtilityClassName } from './defaultSelector';

type NamedToken = Pick<ClassToken, 'name'>;

const CLASS_TOKEN = 'class:';

function joinsCombo(name: string, unwrittenClasses: readonly string[]): boolean {
  return !isUtilityClassName(name) && !unwrittenClasses.includes(name);
}

/** The element's classes a combo is made of, as token names in element order. */
export function comboTokens(tokens: readonly NamedToken[], unwrittenClasses: readonly string[]): readonly string[] {
  return tokens.map((token) => token.name).filter((name) => name.startsWith(CLASS_TOKEN) && joinsCombo(name.slice(CLASS_TOKEN.length), unwrittenClasses));
}

/**
 * The selector to style once `added` joins the element: its combo with the classes
 * already there, or `.added` alone when nothing there takes part.
 */
export function comboWithAdded(added: string, tokens: readonly NamedToken[], unwrittenClasses: readonly string[]): string {
  assert(added.length > 0, 'comboWithAdded: the new class has a name');
  if (!joinsCombo(added, unwrittenClasses)) {
    return `.${added}`;
  }
  const carried = comboTokens(tokens, unwrittenClasses).map((name) => name.slice(CLASS_TOKEN.length));
  return [...carried.filter((name) => name !== added), added].map((name) => `.${name}`).join('');
}

// Two or more classes and nothing else: no tag, state, attribute, combinator, list or escape.
const CLASS_CHAIN = /^(?:\.[^\s.:#[\](),>+~*|\\]+){2,}$/;

/** The classes of a selector that is a combo and nothing more (`.card.is-dark`), else undefined. */
export function comboClassNames(selector: string): readonly string[] | undefined {
  const text = selector.trim();
  return CLASS_CHAIN.test(text) ? text.slice(1).split('.') : undefined;
}

/** The last class of a combo, the one it adds; undefined when `selector` is not one. */
export function comboLastClass(selector: string): string | undefined {
  return comboClassNames(selector)?.at(-1);
}
