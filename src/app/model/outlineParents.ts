// The elements around the selection, for its name tag on the canvas (PreviewOverlays.tsx): the breadcrumb's own trail
// without its two ends, so both ways of picking a parent always offer the same ones, under the same names.
import { assert } from '../../../shared/core/assert';
import type { OutlineParent, OverlayInfo } from '../../features/preview/PreviewOverlays';
import type { PreviewCrumb } from '../../features/preview/PreviewToolbar';

export interface OutlineParentsInput {
  /** The page, then every element down to the selection, outermost first. */
  readonly crumbs: readonly PreviewCrumb[];
  /** The selection is a ::before or ::after of the last crumb, so that element is itself around it. */
  readonly pseudoSelected: boolean;
  readonly pathFor: (id: string | undefined) => string | undefined;
  readonly overlayInfo: (path: string) => OverlayInfo | undefined;
}

export function outlineParentsOf({ crumbs, pseudoSelected, pathFor, overlayInfo }: OutlineParentsInput): readonly OutlineParent[] {
  // The page crumb names no node: picking it clears the selection, which is not picking a parent.
  const nodes = crumbs.flatMap(({ id, label }) => (id === undefined ? [] : [{ id, label }]));
  const around = pseudoSelected ? nodes : nodes.slice(0, -1);
  const parents = around.flatMap(({ id, label }) => {
    const path = pathFor(id);
    const info = path === undefined ? undefined : overlayInfo(path);
    return info === undefined ? [] : [{ id, label: undottedLabel(label), info }];
  });
  assert(parents.length <= crumbs.length, 'outlineParentsOf: never more parents than the breadcrumb names');
  return parents;
}

// An element is named after its first class, written `.card`; the list shows the class as it is named, `card`.
function undottedLabel(label: string): string {
  return label.startsWith('.') && label.length > 1 ? label.slice(1) : label;
}
