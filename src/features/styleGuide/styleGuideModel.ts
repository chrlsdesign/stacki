// What the style guide shows, worked out from the project's variables as the Variables panel reads them
// (src/ipc/variablesBridge.ts): which are colors, text styles, fonts, spacing and the rest. The type and the group of a
// variable are the panel's own (`kind`, a block's title), so a variable is never one thing there and another here; only
// what the panel has no word for, such as a size that is for spacing, is told from the name.
import type { WireColumn } from '../../../shared/ipc/ipcResults';
import type { VariableBlock, VariableCell, VariableGroup, VariablesSnapshot } from '../../ipc/variablesBridge';

export interface GuideVariable {
  readonly name: string;
  /** The name under its group's heading, as the panel has it. */
  readonly label: string;
  /** The variable this one only points at, if it does. */
  readonly reference: string | undefined;
  /** Where the Variables panel shows it. */
  readonly file: string;
  readonly group: number;
}

/** What the values of a group need around them to apply: a theme's class or attribute, else the values themselves. */
export type GuideScope =
  | { readonly kind: 'attribute'; readonly name: string; readonly value: string }
  | { readonly kind: 'values'; readonly values: readonly (readonly [name: string, value: string])[] };

export interface GuideTheme {
  readonly label: string;
  readonly scope: GuideScope;
  /** The variables that name the theme's background and text color, so its samples are drawn on them. */
  readonly background: string | undefined;
  readonly text: string | undefined;
}

export interface GuideSection {
  readonly title: string | undefined;
  readonly variables: readonly GuideVariable[];
}

export interface GuideColors {
  readonly theme: GuideTheme | undefined;
  readonly sections: readonly GuideSection[];
}

/** A size that comes with a line height, a weight and so on, named after it: `--h1`, `--h1-line-height`. */
export interface GuideTextStyle {
  readonly variable: GuideVariable;
  /** The CSS property each of its variables is for. */
  readonly properties: readonly (readonly [property: string, name: string])[];
}

export interface StyleGuideModel {
  readonly colors: readonly GuideColors[];
  readonly themes: readonly GuideTheme[];
  readonly textStyles: readonly GuideTextStyle[];
  readonly fonts: readonly GuideVariable[];
  readonly spacing: readonly GuideVariable[];
  readonly radius: readonly GuideVariable[];
  readonly shadows: readonly GuideVariable[];
  readonly gradients: readonly GuideVariable[];
}

const TEXT_PROPERTIES = ['line-height', 'letter-spacing', 'text-transform', 'font-family', 'font-weight'] as const;
const SIZE_SUFFIXES = ['-font-size', '-size'] as const;
const SPACING = /(^|-)(space|spacing|gap|gutter|margin|padding)(-|$)/;
const NOT_SPACING = /(^|-)(letter|word)-spac/;
const RADIUS = /(^|-)(radius|rounded|corner)(-|$)/;
const FONT = /(^|-)(font|family|typeface)(-|$)/;
// A group typed with a slash is two hyphens in the name: `Color/background` is `--color--background`.
const BACKGROUND = /^--(color-{1,2})?(background|bg|surface)$/;
const TEXT_COLOR = /^--(color-{1,2})?(text|foreground|fg)$/;

interface PlacedCell extends GuideVariable {
  readonly cell: VariableCell;
  readonly title: string | undefined;
}

export function styleGuideModel(snapshot: VariablesSnapshot): StyleGuideModel {
  const colors: GuideColors[] = [];
  const themeSets: (readonly GuideTheme[])[] = [];
  const shared: PlacedCell[] = [];
  for (const file of snapshot.files) {
    for (const [index, group] of file.groups.entries()) {
      // A `<style>` block's variables are one page's or one component's, not the site's.
      if (group.scope !== undefined) {
        continue;
      }
      const columns = group.columns.map((column, at) => {
        const cells = placedCells(group, at, { file: file.rel, index });
        const theme = themeOf(group, at, cells);
        return { cells, theme, sections: colorSections(cells), ofPage: isOfPage(column) };
      });
      const colored = columns.filter(({ sections }) => sections.length > 0);
      colors.push(...colored.map(({ theme, sections }) => ({ theme, sections })));
      themeSets.push(colored.flatMap(({ theme }) => (theme === undefined ? [] : [theme])));
      // The same sizes in another mode are the same rows of the guide, so the first column stands for them.
      const first = columns[0];
      if (first?.ofPage === true) {
        shared.push(...first.cells);
      }
    }
  }
  return { colors, themes: widest(themeSets), ...sharedSections(shared) };
}

function sharedSections(cells: readonly PlacedCell[]): Omit<StyleGuideModel, 'colors' | 'themes'> {
  const textStyles = textStylesOf(cells);
  const members = new Set(textStyles.flatMap(({ variable, properties }) => [variable.name, ...properties.map(([, name]) => name)]));
  const stems = textStyles.map(({ variable }) => `${stemOf(variable.name)}-`);
  const free = cells.filter(({ name }) => !members.has(name) && !stems.some((stem) => name.startsWith(stem)));
  const sizes = free.filter(({ cell }) => cell.kind === 'size' || cell.kind === 'percentage');
  const named = (list: readonly PlacedCell[], pattern: RegExp): readonly GuideVariable[] => list.filter(({ name }) => pattern.test(name.slice(2)));
  return {
    textStyles,
    fonts: named(
      free.filter(({ cell }) => cell.kind === 'font'),
      FONT,
    ),
    spacing: named(
      sizes.filter(({ name }) => !NOT_SPACING.test(name)),
      SPACING,
    ),
    radius: named(sizes, RADIUS),
    shadows: free.filter(({ cell }) => cell.kind === 'shadow'),
    gradients: free.filter(({ cell }) => cell.kind === 'gradient'),
  };
}

function textStylesOf(cells: readonly PlacedCell[]): readonly GuideTextStyle[] {
  const byName = new Map(cells.map((cell) => [cell.name, cell]));
  return cells.flatMap((cell) => {
    if (cell.cell.kind !== 'size') {
      return [];
    }
    const stem = stemOf(cell.name);
    const properties = TEXT_PROPERTIES.flatMap((property) => (byName.has(`${stem}-${property}`) ? [[property, `${stem}-${property}`] as const] : []));
    return properties.length === 0 ? [] : [{ variable: { ...cell, label: stem.slice(2).replace(/-{2,}/g, ' / ') }, properties }];
  });
}

function stemOf(name: string): string {
  const suffix = SIZE_SUFFIXES.find((each) => name.endsWith(each)) ?? '';
  return name.slice(0, name.length - suffix.length);
}

/** One mode's variables in the order the panel lists them; of a table, all of its cells. */
function placedCells(group: VariableGroup, column: number, place: { readonly file: string; readonly index: number }): readonly PlacedCell[] {
  return group.blocks.flatMap((block: VariableBlock) =>
    block.rows.flatMap((row) => {
      const cells = block.kind === 'matrix' ? row.cells : [row.cells[column]];
      return cells.flatMap((cell) => {
        if (cell === undefined) {
          return [];
        }
        // A table's row label is only the end of the name ("100"), which says nothing without its column.
        const label = block.kind === 'matrix' ? cell.name.slice(2) : row.label;
        return [{ cell, title: block.title, name: cell.name, label, reference: cell.ref, file: place.file, group: place.index }];
      });
    }),
  );
}

function colorSections(cells: readonly PlacedCell[]): readonly GuideSection[] {
  const sections: { title: string | undefined; variables: GuideVariable[] }[] = [];
  for (const cell of cells) {
    if (cell.cell.kind !== 'color') {
      continue;
    }
    const last = sections.at(-1);
    if (last !== undefined && last.title === cell.title) {
      last.variables.push(cell);
    } else {
      sections.push({ title: cell.title, variables: [cell] });
    }
  }
  return sections;
}

function themeOf(group: VariableGroup, at: number, cells: readonly PlacedCell[]): GuideTheme | undefined {
  const column = group.columns[at];
  if (column === undefined) {
    return undefined;
  }
  if (group.kind === 'single' && isOfPage(column)) {
    return undefined;
  }
  const values = cells.map(({ cell }) => [cell.name, cell.value] as const);
  const attribute =
    group.kind === 'modes' && column.context.length === 0
      ? selectorsOf(column)
          .map(attributeOf)
          .find((found) => found !== undefined)
      : undefined;
  return {
    label: column.label,
    scope: attribute ?? { kind: 'values', values },
    background: cells.find(({ name }) => BACKGROUND.test(name))?.name,
    text: cells.find(({ name }) => TEXT_COLOR.test(name))?.name,
  };
}

function selectorsOf(column: WireColumn): readonly string[] {
  return column.selector.split(',').map((selector) => selector.trim());
}

/** Whether the whole page has the column's values, whatever its theme or width. */
function isOfPage(column: WireColumn): boolean {
  return column.context.length === 0 && selectorsOf(column).some((selector) => /^(:root|html|body|:host|\*)$/.test(selector));
}

/** The attribute that gives an element a theme, where one class or one data attribute is all its selector asks for. */
function attributeOf(selector: string): Extract<GuideScope, { kind: 'attribute' }> | undefined {
  const bare = selector.replace(/^(:root|html|body)(?=[.[])/, '');
  const className = /^\.([\w-]+)$/.exec(bare)?.[1];
  if (className !== undefined) {
    return { kind: 'attribute', name: 'class', value: className };
  }
  const [, name, value] = /^\[(data-[\w-]+)=["']?([\w-]+)["']?\]$/.exec(bare) ?? [];
  return name === undefined || value === undefined ? undefined : { kind: 'attribute', name, value };
}

// Buttons are drawn once per theme. The themes of a site are its largest set of modes with colors; a card's or a tag's
// own two looks are not.
function widest(sets: readonly (readonly GuideTheme[])[]): readonly GuideTheme[] {
  return sets.reduce<readonly GuideTheme[]>((best, set) => (set.length > best.length ? set : best), []);
}
