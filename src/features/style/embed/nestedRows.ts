// Which queries nested in a rule an edit can go to, and which new ones are nested beside them.
//
// `.card { @media (width < 30rem) { … } }` is one row of the breakpoint list. Following the canvas picked it on
// Phone wherever it was written, but it does nothing in two cases:
//   - the class's wider sizes are written below the rule (`@media (width < 48rem) { .card { … } }`): they hold on
//     the phone too, come later, and win;
//   - another class of the same element is being edited: inside `.card { … }` a rule for `.is-dark` means
//     `.card .is-dark`, which is not this element.
// Such a row is skipped, and the edit goes to a `@media (width < 30rem)` block of its own, below the wider ones.
//
// The other way round, a wider size first styled while `.card` nests a narrower one is nested as well, above it:
// written below the rule it would take the phone over.

import { isOverridden } from '../model/queryOrder';
import { queryWidthSpan } from '../model/queryWidth';
import { listAtRuleBlocks } from '../model/css';
import { nestedQueryOfKey, placedContextKey, sourcedContextKey, splitSourcedKey } from '../model/queryWrapper';
import { selectorsMatch } from '../model/resolved';
import type { RuleModel } from '../model/cascade';
import type { EmbedDocument } from '../model/webflow';
import type { FollowBreakpointContext } from './followBreakpoint';

/** The nested rows an edit of `activeSelector` would do nothing in. */
export function skippedNestedRows(
  documents: readonly Pick<EmbedDocument, 'source' | 'regions'>[],
  model: RuleModel | undefined,
  activeSelector: string,
): ReadonlySet<string> {
  const skipped = new Set<string>();
  if (activeSelector === '') {
    return skipped;
  }
  const ownSelectors = [...(model?.base ?? []), ...(model?.conditional ?? [])].flatMap((matched) => matched.matchedSelectors.map((selector) => selector.text));
  for (const { source, regions } of documents) {
    for (const { atContext, node, placement } of regions.flatMap(listAtRuleBlocks)) {
      if (placement.kind !== 'nested') {
        continue;
      }
      const { wrapper } = placement;
      const useless = selectorsMatch(wrapper, activeSelector)
        ? isOverridden(node, activeSelector, undefined)
        : ownSelectors.some((selector) => selectorsMatch(selector, wrapper));
      if (useless) {
        skipped.add(sourcedContextKey(placedContextKey(atContext.join(' › '), placement), source.key));
      }
    }
  }
  return skipped;
}

/** The key a query not written yet gets: nested in the active selector's rule where that nests a narrower size, else top-level. */
export function unwrittenQueryKey(
  query: string,
  contexts: readonly FollowBreakpointContext[],
  skipped: ReadonlySet<string>,
  activeSelector: string,
  rootFontSizePx: number,
): string {
  const span = queryWidthSpan(query, rootFontSizePx);
  for (const { key, embedAtContext } of contexts) {
    const nested = nestedQueryOfKey(key);
    const { source } = splitSourcedKey(key);
    if (nested === undefined || source === undefined || skipped.has(key) || !selectorsMatch(nested.wrapper, activeSelector)) {
      continue;
    }
    const other = queryWidthSpan(embedAtContext ?? '', rootFontSizePx);
    if (span?.side === 'upper' && other?.side === 'upper' && other.px < span.px) {
      return sourcedContextKey(placedContextKey(query, { kind: 'nested', wrapper: nested.wrapper }), source);
    }
  }
  return query;
}
