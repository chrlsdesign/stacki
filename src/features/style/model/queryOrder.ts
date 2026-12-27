// Where a new query block, or a new base rule, goes in a stylesheet so that it takes effect.
//
// `@media` adds no specificity: of two rules with the same selector, the later one wins wherever both
// hold. So a value written for a breakpoint is only seen when its block comes
//   - after the selector's own base rule (`.card { … }` below `@media (width < 30rem) { .card { … } }`
//     wins on the phone too, and the phone's value does nothing), and
//   - after the selector's blocks for weaker breakpoints and before its stronger ones: `width < 48rem`
//     holds on the phone as well, so written below `width < 30rem` it takes the phone over, and
//   - after the selector's `width >= X` blocks that overlap it, for a `width < Y` one: the narrower screens'
//     own value wins where both hold.
// Blocks were always added at the end, and an existing block for the same query was always reused, so
// which breakpoint won depended on the order the person happened to style them in.
//
// Only rules with the same selector are compared (`selectorKey`): what another selector does is the
// author's own order, which is never touched. Existing rules are never moved.
//
// A block nested in the selector's rule (`.card { @media (width < 30rem) { … } }`) sits where that rule does,
// so every block for the selector below the rule comes later. `isOverridden` says whether such a value, or one
// in a block the author wrote out of order, is taken over at its own size; `nestedSlot` keeps the blocks in one rule in order.

import { Rule, type AtRule, type ChildNode, type Root } from 'postcss';
import { queryWidthSpan, type QueryWidthSpan } from './queryWidth';
import { selectorKey } from './resolved';
import { selectorListMembers } from './selectorParse';

const CONDITIONAL_AT_RULES: ReadonlySet<string> = new Set(['media', 'supports', 'container']);

// The size every reader in the panel measures a media `rem` with (model/queryWidth.ts).
const ROOT_FONT_SIZE_PX = 16;

/** The gap a block may sit in: after `after` and before `before`, each undefined where nothing limits that side. */
export interface QuerySlot {
  readonly after: ChildNode | undefined;
  readonly before: ChildNode | undefined;
}

/** Where a block for `query` (`@media (width < 48rem)`) that styles `selector` may sit among `container`'s children. */
export function querySlot(container: Root | AtRule, query: string, selector: string): QuerySlot {
  const keys = selectorKeys(selector);
  const span = queryWidthSpan(query, ROOT_FONT_SIZE_PX);
  let after: ChildNode | undefined;
  let before: ChildNode | undefined;
  for (const child of container.nodes ?? []) {
    const order = orderAgainst(child, span, keys);
    if (order === 'precedes') {
      // A stronger block above this one is already overridden by it, so it no longer limits anything.
      after = child;
      before = undefined;
    } else if (order === 'follows') {
      before ??= child;
    }
  }
  return { after, before };
}

/** Whether `block`, a child of the slot's container, already sits in the slot. */
export function isInSlot(container: Root | AtRule, block: AtRule, slot: QuerySlot): boolean {
  const index = container.index(block);
  if (slot.after !== undefined && index <= container.index(slot.after)) {
    return false;
  }
  return slot.before === undefined || index < container.index(slot.before);
}

/** The first query block in `container` that styles `selector`: a new base rule for it goes above that block. */
export function firstQueryStyling(container: Root | AtRule, selector: string): AtRule | undefined {
  const keys = selectorKeys(selector);
  return (container.nodes ?? []).find((child): child is AtRule => isQueryBlock(child) && stylesSelector(child, keys));
}

function orderAgainst(child: ChildNode, span: QueryWidthSpan | undefined, keys: ReadonlySet<string>): 'precedes' | 'follows' | 'unrelated' {
  if (child.type === 'rule') {
    return sharesKey(child.selector, keys) ? 'precedes' : 'unrelated';
  }
  if (span === undefined || !isQueryBlock(child) || !stylesSelector(child, keys)) {
    return 'unrelated';
  }
  return spanOrder(spanOf(child), span);
}

const spanOf = (block: AtRule): QueryWidthSpan | undefined => queryWidthSpan(`@${block.name} ${block.params}`, ROOT_FONT_SIZE_PX);

// Whether a block for `other` belongs above or below one for `span`.
function spanOrder(other: QueryWidthSpan | undefined, span: QueryWidthSpan): 'precedes' | 'follows' | 'unrelated' {
  if (other === undefined || other.px === span.px) {
    return 'unrelated';
  }
  if (other.side !== span.side) {
    const [lower, upper] = span.side === 'lower' ? [span, other] : [other, span];
    if (lower.px > upper.px) {
      return 'unrelated';
    }
    return span.side === 'upper' ? 'precedes' : 'follows';
  }
  // Desktop first, the smaller width is the stronger breakpoint; mobile first, the larger.
  const stronger = span.side === 'upper' ? other.px < span.px : other.px > span.px;
  return stronger ? 'follows' : 'precedes';
}

/** The nested block of `rule` a new one for `query` goes above: the first for a stronger breakpoint. */
export function nestedSlot(rule: Rule, query: string): AtRule | undefined {
  const span = queryWidthSpan(query, ROOT_FONT_SIZE_PX);
  if (span === undefined) {
    return undefined;
  }
  return (rule.nodes ?? []).find((child): child is AtRule => isQueryBlock(child) && spanOrder(spanOf(child), span) === 'follows');
}

/**
 * Whether what `block` sets for `selector` is taken over at the block's own size by something written later for the
 * same selector: a weaker breakpoint, or its base rule. With `prop` only what sets that property counts.
 */
export function isOverridden(block: AtRule, selector: string, prop: string | undefined): boolean {
  const span = spanOf(block);
  if (span === undefined) {
    return false;
  }
  const wins = (child: ChildNode): boolean => isQueryBlock(child) && spanOrder(spanOf(child), span) === 'precedes';
  if (!(block.parent instanceof Rule)) {
    return siblingsBelow(block).some((child) => overrides(child, selector, prop, wins));
  }
  const inside = siblingsBelow(block).some((child) => (child.type === 'decl' ? setsProp(child.prop, prop) : wins(child) && declares(child, prop)));
  return inside || siblingsBelow(block.parent).some((child) => overrides(child, selector, prop, wins));
}

/** Whether a block for `query` nested in `rule` would be taken over by what is written for `selector` below the rule. */
export function isNestingOverridden(rule: Rule, query: string, selector: string): boolean {
  const span = queryWidthSpan(query, ROOT_FONT_SIZE_PX);
  if (span === undefined) {
    return false;
  }
  const wins = (child: ChildNode): boolean => isQueryBlock(child) && spanOrder(spanOf(child), span) === 'precedes';
  return siblingsBelow(rule).some((child) => overrides(child, selector, undefined, wins));
}

function siblingsBelow(node: ChildNode): readonly ChildNode[] {
  const siblings: ChildNode[] = [];
  for (let next = node.next(); next !== undefined; next = next.next()) {
    siblings.push(next);
  }
  return siblings;
}

// A later child of the stylesheet that takes over: the selector's base rule, or a block that wins and styles it.
function overrides(child: ChildNode, selector: string, prop: string | undefined, wins: (child: ChildNode) => boolean): boolean {
  const keys = selectorKeys(selector);
  if (child.type === 'rule') {
    return sharesKey(child.selector, keys) && declares(child, prop);
  }
  return (
    child.type === 'atrule' &&
    wins(child) &&
    (child.nodes ?? []).some((inner) => inner.type === 'rule' && sharesKey(inner.selector, keys) && declares(inner, prop))
  );
}

const declares = (block: ChildNode, prop: string | undefined): boolean =>
  (block.type === 'rule' || block.type === 'atrule') && (block.nodes ?? []).some((child) => child.type === 'decl' && setsProp(child.prop, prop));

// A shorthand sets its longhands (`background` over `background-color`), and a longhand takes back its part.
function setsProp(written: string, prop: string | undefined): boolean {
  return prop === undefined || written === prop || written.startsWith(`${prop}-`) || prop.startsWith(`${written}-`);
}

function isQueryBlock(child: ChildNode): child is AtRule {
  return child.type === 'atrule' && CONDITIONAL_AT_RULES.has(child.name.toLowerCase());
}

function stylesSelector(block: AtRule, keys: ReadonlySet<string>): boolean {
  return (block.nodes ?? []).some((child) => child.type === 'rule' && sharesKey(child.selector, keys));
}

function sharesKey(selectorText: string, keys: ReadonlySet<string>): boolean {
  return selectorListMembers(selectorText).some((member) => keys.has(selectorKey(member.text)));
}

function selectorKeys(selector: string): ReadonlySet<string> {
  return new Set(selectorListMembers(selector).map((member) => selectorKey(member.text)));
}
