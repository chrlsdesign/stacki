// The query a person wrote by hand for a breakpoint, where its number is not the breakpoint's own.
//
// Phone is 479 pixels wide, and a stylesheet may say `max-width: 469px` or `width < 40rem` for the same
// size. Read by the numbers alone the first does not hold on the Phone canvas and the second is not the
// `< 30rem` query, so an edit on Phone went to Base or to a second query beside the one already there.
//
// A query stands for a breakpoint when it only has an upper bound and that bound is close:
//   - wider: it holds on the whole breakpoint and ends before the next wider one, at most a third wider
//     (`< 40rem` and `max-width: 600px` for Phone, `max-width: 991px` for Tablet). Never for the widest
//     breakpoint, whose next size is Desktop;
//   - narrower: at most NARROWER_PX_MAX pixels short of it (`max-width: 469px`, `max-width: 750px`). The narrowest
//     breakpoint takes any down to three quarters of its width (`max-width: 375px`), as no other size could be meant.
// A narrower one does not hold at the breakpoint's own width, so it stands for the breakpoint only when
// the canvas was put on that device and can be moved inside the query, where its styles show. At a width
// somebody dragged to, only queries that hold there count.

import { assert } from '../../../../shared/core/assert';
import type { ResolvedBreakpoint } from '../../../../shared/properties/projectBreakpoints';
import { canvasWidthForQuery, queryWidthSpan } from '../model/queryWidth';
import { followedContextKey } from '../model/followWidth';
import type { SmallerBreakpointEdits } from '../../../lib/smallerBreakpointEdits';
import { existingQueryKey } from './addQueryModel';
import { followBreakpoint, rowsWithin, smallerBreakpointAt, type FollowBreakpointContext } from './followBreakpoint';

const NARROWER_PX_MAX = 20;
const NARROWEST_SHARE_MIN = 0.75;
const WIDER_SHARE_MAX = 4 / 3;

/** A hand-written query that stands for a breakpoint. */
export interface HandWrittenRow {
  readonly key: string;
  /** Where the query ends, in pixels. */
  readonly upperPx: number;
  /** The widest canvas the query holds at. */
  readonly widthPx: number;
}

export interface HandWrittenInput {
  readonly contexts: readonly FollowBreakpointContext[];
  readonly breakpoint: ResolvedBreakpoint;
  readonly breakpoints: readonly ResolvedBreakpoint[];
  /** Whether the canvas is on the breakpoint's own device and can be moved, or at a width of its own. */
  readonly canvas: 'device' | 'width';
  /** The rows the selected element already has styles in: one of these is preferred. */
  readonly styledKeys: ReadonlySet<string>;
  readonly rootFontSizePx: number;
}

/** The row that stands for `breakpoint`: one the element is styled in first, then the closest, then the first listed. */
export function handWrittenRow(input: HandWrittenInput): HandWrittenRow | undefined {
  const { contexts, breakpoint, breakpoints, canvas, styledKeys, rootFontSizePx } = input;
  assert(breakpoint.direction === 'down', 'handWrittenRow: only a breakpoint narrower than Desktop has a query of its own to replace');
  const smaller = breakpoints.filter((other) => other.direction === 'down');
  const nextWiderPx = Math.min(...smaller.map((other) => other.widthPx).filter((widthPx) => widthPx > breakpoint.widthPx));
  const isNarrowest = smaller.every((other) => other.widthPx >= breakpoint.widthPx);
  // Measured from the boundary, one past the canvas width, so `< 40rem` is exactly a third wider than `< 30rem`.
  const widestPx = Number.isFinite(nextWiderPx) ? Math.min(nextWiderPx - 1, (breakpoint.widthPx + 1) * WIDER_SHARE_MAX) : breakpoint.widthPx;
  const nearPx = breakpoint.widthPx - NARROWER_PX_MAX;
  const narrowestPx = canvas === 'width' ? breakpoint.widthPx : isNarrowest ? Math.min(nearPx, breakpoint.widthPx * NARROWEST_SHARE_MIN) : nearPx;

  let best: { readonly row: HandWrittenRow; readonly styled: boolean; readonly distancePx: number } | undefined;
  for (const context of contexts) {
    const atContext = context.embedAtContext ?? '';
    const span = queryWidthSpan(atContext, rootFontSizePx);
    const width = canvasWidthForQuery(atContext, rootFontSizePx);
    if (span?.side !== 'upper' || width.kind !== 'width') {
      continue;
    }
    if (width.widthPx < narrowestPx || width.widthPx > widestPx) {
      continue;
    }
    const styled = styledKeys.has(context.key);
    const distancePx = Math.abs(width.widthPx - breakpoint.widthPx);
    const better = best === undefined || (styled === best.styled ? distancePx < best.distancePx : styled);
    if (better) {
      best = { row: { key: context.key, upperPx: span.px, widthPx: width.widthPx }, styled, distancePx };
    }
  }
  return best?.row;
}

/** The row following picks at a canvas width, and the width to move the canvas to where that row does not hold there. */
export interface FollowedRow {
  readonly key: string;
  readonly moveToPx: number | undefined;
}

/**
 * The row an edit goes to at `widthPx`: a query that holds there, the breakpoint's own query even before it
 * is written (followBreakpoint.ts), or the one written by hand for that breakpoint in its place.
 */
export function followedRowAt(input: {
  readonly contexts: readonly FollowBreakpointContext[];
  readonly widthPx: number;
  readonly breakpoints: readonly ResolvedBreakpoint[];
  readonly edits: SmallerBreakpointEdits;
  /** The device the canvas is on, where the panel may move the canvas; undefined for a width alone. */
  readonly device: string | undefined;
  readonly styledKeys: ReadonlySet<string>;
  /** Rows an edit would do nothing in (embed/nestedRows.ts). The size is still the file's own, so no other stands in for it. */
  readonly skippedKeys: ReadonlySet<string>;
  /** The key of the breakpoint's own query while it is not written: at the top level, or nested among the class's other sizes. */
  readonly unwrittenKey: (query: string) => string;
  readonly rootFontSizePx: number;
}): FollowedRow {
  const { widthPx, breakpoints, edits, device, styledKeys, skippedKeys, unwrittenKey, rootFontSizePx } = input;
  const contexts = input.contexts.filter((context) => !skippedKeys.has(context.key));
  const breakpoint = smallerBreakpointAt(widthPx, breakpoints);
  if (breakpoint === undefined) {
    return { key: followedContextKey(contexts, widthPx, rootFontSizePx), moveToPx: undefined };
  }
  const canvas = device === breakpoint.id && widthPx === breakpoint.widthPx ? 'device' : 'width';
  const skipped = input.contexts.filter((context) => skippedKeys.has(context.key));
  const written =
    existingQueryKey(skipped, breakpoint.setting, 'down') === undefined
      ? handWrittenRow({ contexts, breakpoint, breakpoints, canvas, styledKeys, rootFontSizePx })
      : undefined;
  if (written !== undefined && written.widthPx < widthPx) {
    return { key: written.key, moveToPx: written.widthPx };
  }
  const target = followBreakpoint(contexts, widthPx, breakpoints, edits);
  const needsRow = target !== undefined && target.existingKey === undefined && written === undefined;
  const rows = needsRow ? [...contexts, { key: unwrittenKey(target.query), embedAtContext: target.query }] : contexts;
  // The person's choice to keep edits on smaller sizes: a row that also holds above this size is passed over.
  const boundary = Math.max(target?.boundaryPx ?? 0, written?.upperPx ?? 0);
  const eligible = edits === 'only-down' ? rowsWithin(rows, boundary, widthPx, rootFontSizePx) : rows;
  return { key: followedContextKey(eligible, widthPx, rootFontSizePx), moveToPx: undefined };
}
