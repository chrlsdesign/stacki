// What the class box shows, as Webflow's does: each class on the element once, and when a
// parent of the combo is what is styled, only the parent, with a way back. What else styles
// the element is in the Inheriting list, where the selector to style is chosen.
// Pure: it reads names and selectors and picks nothing.
import { assert } from '../../../../shared/core/assert';
import { comboClassNames, comboTokens } from './comboClasses';
import { selectorKey, selectorsMatch } from './resolved';
import { selectorPieces } from './selectorPieces';
import { withSelectorState } from './selectorState';

export interface ClassBoxInput {
  /** The element's classes, in element order. */
  readonly names: readonly string[];
  /** Those its own source does not name, which join no combo. */
  readonly unwritten: readonly string[];
  readonly tag: string | undefined;
  /** The selector being styled, '' for none. */
  readonly activeSelector: string;
  readonly styling: 'combo' | 'separate';
}

export interface ClassBoxChip {
  readonly name: string;
  /** Whether the styles being edited are this class's. */
  readonly lit: boolean;
  /** The classes its menu is about, itself last: a combo's class is duplicated with its combo. */
  readonly chain: readonly string[];
}

export interface ClassBox {
  readonly chips: readonly ClassBoxChip[];
  /** What is styled when it is no class of the element: a tag, a nested selector. */
  readonly other: string | undefined;
  /** Where Back goes; undefined when the box already shows it. */
  readonly back: string | undefined;
}

const classSelector = (names: readonly string[]): string => names.map((name) => `.${name}`).join('');

function comboOf(input: ClassBoxInput): readonly string[] {
  const tokens = input.names.map((name) => ({ name: `class:${name}` }));
  return comboTokens(tokens, input.unwritten).map((token) => token.slice('class:'.length));
}

/** The selector an element is styled through when nothing else is chosen. */
export function homeSelector(input: ClassBoxInput): string {
  const combo = comboOf(input);
  if (input.styling === 'combo' && combo.length > 0) {
    return classSelector(combo);
  }
  const first = input.names[0];
  return first === undefined ? (input.tag ?? '') : `.${first}`;
}

// The classes a selector is made of, whatever its state; undefined when it says more.
function classesStyled(input: ClassBoxInput): readonly string[] | undefined {
  const atRest = withSelectorState(input.activeSelector.replace(/::[\w-]+$/, ''), '');
  const pieces = selectorPieces(atRest);
  return pieces?.every((piece) => piece.kind === 'class') === true ? pieces.map((piece) => piece.text) : comboClassNames(atRest);
}

export function classBoxOf(input: ClassBoxInput): ClassBox {
  const combo = comboOf(input);
  const home = homeSelector(input);
  const chain = (name: string): readonly string[] => (input.styling === 'combo' && combo.includes(name) ? combo.slice(0, combo.indexOf(name) + 1) : [name]);
  const chipsOf = (names: readonly string[], lit: readonly string[]): readonly ClassBoxChip[] =>
    names.map((name) => ({ name, lit: lit.includes(name), chain: chain(name) }));
  const back = home === '' ? undefined : home;
  if (input.activeSelector === '') {
    return { chips: chipsOf(input.names, []), other: undefined, back };
  }
  const styled = classesStyled(input);
  if (styled === undefined) {
    const atHome = selectorsMatch(input.activeSelector, home);
    return { chips: [], other: input.activeSelector, back: atHome ? undefined : back };
  }
  // A class just typed or renamed is styled a moment before the element is known to carry it:
  // it takes its place at once, so the box does not blink through another view.
  const arriving = styled.filter((name) => !input.names.includes(name));
  if (arriving.length > 0) {
    const kept = input.styling === 'separate' ? input.names : input.names.filter((name) => styled.includes(name));
    return { chips: chipsOf([...kept, ...arriving], styled), other: undefined, back: undefined };
  }
  if (input.styling === 'separate' || combo.every((name) => styled.includes(name))) {
    return { chips: chipsOf(input.names, styled), other: undefined, back: undefined };
  }
  const parent = input.names.filter((name) => styled.includes(name));
  assert(parent.length > 0, 'classBoxOf: a styled class is on the element');
  return { chips: chipsOf(parent, styled), other: undefined, back };
}

/**
 * The selectors the Inheriting list offers although no rule is written for them yet: the
 * tag (every div), then each step of the combo (`.card`, `.card.is-dark`), or each class
 * alone when classes are separate.
 */
export function stepsWithoutStyles(input: ClassBoxInput, listed: readonly string[]): readonly string[] {
  const combo = comboOf(input);
  const steps = input.styling === 'combo' && combo.length > 0 ? combo.map((_name, index) => combo.slice(0, index + 1)) : input.names.map((name) => [name]);
  const known = new Set(listed.map(selectorKey));
  return [...(input.tag === undefined ? [] : [input.tag]), ...steps.map(classSelector)].filter((step) => !known.has(selectorKey(step)));
}
