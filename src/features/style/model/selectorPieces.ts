// A selector as the interface shows it: its classes by name, without CSS's dot, the way
// Webflow does. `.card.is-dark:hover` is card, is-dark, hover. The CSS keeps its dots; this is
// only how one is read. A selector with more to it (a list, `:not()`, siblings) is shown as
// the code it is, since names alone would leave part of it out.
import { assert } from '../../../../shared/core/assert';

export interface SelectorPiece {
  readonly kind: 'tag' | 'class' | 'state' | 'attribute' | 'inside';
  /** What is shown: `card`, `hover`, `div`, `[data-x]`; empty for `inside`, the step into a parent's child. */
  readonly text: string;
}

const IDENTIFIER = String.raw`(?:[\w\u0080-\uFFFF-]|\\.)+`;
const PART = new RegExp(String.raw`^(?:(${IDENTIFIER})|\.(${IDENTIFIER})|::?([\w-]+)|(\[[^\]]+\]))`);
// A component's zero-specificity base, `:where(.heading)`: the class is what it is about.
const LONE_WHERE = /^:where\((\.[^\s.,:()[\]>+~]+)\)/;

/** The selector's pieces in order, or undefined when names cannot say all of it. */
export function selectorPieces(selector: string): readonly SelectorPiece[] | undefined {
  const compounds = selector.trim().split(/\s*>\s*|\s+/);
  const out: SelectorPiece[] = [];
  for (const [index, compound] of compounds.entries()) {
    const pieces = compoundPieces(compound);
    if (pieces === undefined) {
      return undefined;
    }
    if (index > 0) {
      out.push({ kind: 'inside', text: '' });
    }
    out.push(...pieces);
  }
  // `:target` alone names no element: its code says more than the word.
  return out.some((piece) => piece.kind === 'tag' || piece.kind === 'class') ? out : undefined;
}

/** The selector in one line of words: `card is-dark hover`, or its code when names cannot say it. */
export function selectorLabel(selector: string): string {
  const pieces = selectorPieces(selector);
  return pieces === undefined ? selector : pieces.map((piece) => (piece.kind === 'inside' ? '›' : piece.text)).join(' ');
}

/** The element's selector once it has no class `name`, '' when that was all of it; undefined when it never named it. */
export function withoutClass(selector: string, name: string): string | undefined {
  const pieces = selectorPieces(selector);
  if (pieces === undefined || !pieces.some((piece) => piece.kind === 'class' && piece.text === name)) {
    return undefined;
  }
  const rest = pieces.filter((piece) => piece.kind === 'class' && piece.text !== name);
  // Only a plain combo has a remainder that still styles this element.
  return pieces.every((piece) => piece.kind === 'class' || piece.kind === 'state') ? rest.map((piece) => `.${piece.text}`).join('') : '';
}

function compoundPieces(compound: string): readonly SelectorPiece[] | undefined {
  const out: SelectorPiece[] = [];
  let rest = compound.replace(LONE_WHERE, '$1');
  while (rest !== '') {
    const part = PART.exec(rest);
    // A tag is only ever first; `(` after a state is an argument the names would drop.
    if (part === null || (part[1] !== undefined && out.length > 0) || rest[part[0].length] === '(') {
      return undefined;
    }
    out.push(pieceOf(part));
    assert(part[0].length > 0, 'compoundPieces: every part is some of the text');
    rest = rest.slice(part[0].length);
  }
  return out.length === 0 ? undefined : out;
}

function pieceOf(part: RegExpExecArray): SelectorPiece {
  const [, tag, className, state, attribute] = part;
  if (tag !== undefined) {
    return { kind: 'tag', text: tag };
  }
  if (className !== undefined) {
    return { kind: 'class', text: className.replace(/\\(.)/g, '$1') };
  }
  if (state !== undefined) {
    return { kind: 'state', text: state };
  }
  assert(attribute !== undefined, 'pieceOf: a part is one of the four');
  return { kind: 'attribute', text: attribute };
}
