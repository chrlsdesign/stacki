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

import type { AtRule, ChildNode, Root } from 'postcss';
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
  const other = queryWidthSpan(`@${child.name} ${child.params}`, ROOT_FONT_SIZE_PX);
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
