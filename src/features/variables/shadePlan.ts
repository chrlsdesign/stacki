// Where a color's shades go in the sheet: the name each is saved under and the declaration it follows. Pure, so the
// whole scale is checked before anything is written: a name already taken refuses all of it instead of leaving half.
import { err, ok, type Result } from '../../../shared/core/result';
import { assert } from '../../../shared/core/assert';
import { groupedVariableName, statedGroupOf } from '../../../shared/properties/variableGroups';
import type { VariableBlock, VariableCell, VariableRow } from '../../ipc/variablesBridge';
import type { ColorShade } from './colorShades';
import { typedGroupVariable } from './variableRows';

export interface ShadeAddition {
  readonly file: string;
  readonly selector: string;
  readonly name: string;
  readonly value: string;
  readonly after: string;
}
interface ShadeRequest {
  readonly blocks: readonly VariableBlock[];
  /** The name before the numbers, as typed: `Color/brand`. */
  readonly typed: string;
  readonly shades: readonly ColorShade[];
  /** The variable the shades were made from; they follow it unless their group is already in the sheet. */
  readonly from?: string | undefined;
}
export type ShadeRefusal = { readonly kind: 'badName'; readonly name: string } | { readonly kind: 'taken'; readonly name: string };

export function planShades({ blocks, typed, shades, from }: ShadeRequest): Result<readonly ShadeAddition[], ShadeRefusal> {
  const rows = blocks.flatMap((block) => block.rows);
  const existing = new Set(rows.flatMap((row) => row.cells.flatMap((cell) => cell?.name ?? [])));
  const spelled = [...existing];
  const named: { readonly name: string; readonly value: string }[] = [];
  for (const shade of shades) {
    const name = /\/\s*$/.test(typed) ? undefined : groupedVariableName(`${typed}-${shade.number}`, spelled);
    if (name === undefined || !/^--[^\s{}();:,/'"]+$/.test(name)) {
      return err({ kind: 'badName', name: typed });
    }
    if (existing.has(name)) {
      return err({ kind: 'taken', name });
    }
    named.push({ name, value: shade.value });
  }
  const neighbour = typedGroupVariable(blocks, `${typed}-`)?.after ?? rows.find((row) => from !== undefined && row.name === from) ?? rows.at(-1);
  const additions = placesOf(neighbour).flatMap((place) =>
    named.map(({ name, value }, index) => ({
      file: place.file,
      selector: place.selector,
      name,
      value,
      // Each follows the one before it, so the file holds the scale in order.
      after: named[index - 1]?.name ?? place.name,
    })),
  );
  assert(additions.length % shades.length === 0, 'planShades: every rule takes the whole scale');
  return ok(additions);
}

// The rules the neighbour is declared in, once each: a variable with modes gets its shades in every mode, or they
// would be missing wherever the first rule does not apply. A matrix's columns are all the same rule.
function placesOf(row: VariableRow | undefined): readonly VariableCell[] {
  const places = new Map<string, VariableCell>();
  for (const cell of row?.cells ?? []) {
    if (cell !== undefined) {
      places.set(`${cell.file}\n${cell.selector}`, cell);
    }
  }
  return [...places.values()];
}

/** The name the dialog starts with for shades of `variable`: its own, in its group, or in a Color group when it has none. */
export function shadesNameOf(variable: string): string {
  const stated = statedGroupOf(variable);
  if (stated === undefined) {
    return `Color/${variable.replace(/^--(color-)?/, '')}`;
  }
  return `${stated.title.replaceAll(' / ', '/')}/${stated.label}`;
}
