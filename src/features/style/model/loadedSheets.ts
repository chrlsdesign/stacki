// Which stylesheets the page on the canvas really loads.
//
// The panel reads every stylesheet of the project and every component's global `<style>`, because
// any of them may style the page. One the page does not load styles nothing on it, though, even
// when its selector matches: listing such a rule shows a value the page does not have, and an
// edit to it changes other pages and leaves this one as it was. So the canvas says which files its
// styles came from (electron/preload/frameLoadedSheets.ts) and the matcher passes over the rest.
//
// A file can reach the page inside another one: `global.css` with `@import './buttons.css'` arrives
// as one stylesheet named after `global.css`. So each file is known by its carriers: itself and every
// file that imports it, however indirectly. Where that cannot be told, the file counts as loaded.

import { assert } from '../../../../shared/core/assert';
import { sheetPathIsSource } from '../../../../shared/properties/liveRules';

/** A stylesheet, or a file with `<style>` blocks, as the panel read it. */
export type SheetText = {
  readonly key: string;
  /** Undefined for a block of the open file, which is the page itself. */
  readonly path: string | undefined;
  readonly code: string;
};

/** The project-relative files that bring a file's rules to a page. */
export type Carriers = readonly string[];

// `@import`, and Sass's `@use` and `@forward`, up to the end of the statement.
const IMPORT_STATEMENT = /@(?:import|use|forward)\s+([^;{}]+)/gi;
const QUOTED_OR_URL = /"([^"]+)"|'([^']+)'|url\(\s*([^)"'\s]+)\s*\)/gi;
// An inline block is written into the page as it is, with nothing that names its file.
const INLINE_STYLE_TAG = /<style\b[^>]*\bis:inline\b/i;

// The name an import and a file share: `_buttons.scss`, `@/styles/buttons` and `./buttons.css` are
// all `buttons`. Aliases and Sass's rules are not resolved: a shared name counts as an import, so
// a doubt leaves the file listed.
function stemOf(path: string): string {
  const last =
    path
      .replace(/[?#].*$/, '')
      .split(/[\\/]/)
      .pop() ?? '';
  return last
    .replace(/\.[^.]+$/, '')
    .replace(/^_/, '')
    .toLowerCase();
}

function importedStems(code: string): ReadonlySet<string> {
  const stems = new Set<string>();
  for (const statement of code.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(IMPORT_STATEMENT)) {
    for (const target of (statement[1] ?? '').matchAll(QUOTED_OR_URL)) {
      stems.add(stemOf(target[1] ?? target[2] ?? target[3] ?? ''));
    }
  }
  return stems;
}

function projectRelative(path: string, projectPath: string | undefined): string {
  const clean = path.replace(/\\/g, '/');
  const root = projectPath?.replace(/\\/g, '/').replace(/\/+$/, '');
  const inside = root !== undefined && root !== '' && clean.startsWith(`${root}/`) ? clean.slice(root.length + 1) : clean;
  return inside.replace(/^\/+/, '');
}

/** The carriers of each file by its key. A file that may be on the page unnamed has none listed. */
export function carriersOf(sheets: readonly SheetText[], projectPath: string | undefined): ReadonlyMap<string, Carriers> {
  const importersOf = new Map<string, SheetText[]>();
  for (const sheet of sheets) {
    for (const stem of importedStems(sheet.code)) {
      importersOf.set(stem, [...(importersOf.get(stem) ?? []), sheet]);
    }
  }
  const carriers = new Map<string, Carriers>();
  for (const sheet of sheets) {
    const reaching = new Set<SheetText>([sheet]);
    // The loop also visits the importers it adds. Each file is added once, so it ends.
    for (const reached of reaching) {
      for (const importer of reached.path === undefined ? [] : (importersOf.get(stemOf(reached.path)) ?? [])) {
        reaching.add(importer);
      }
    }
    assert(reaching.size <= sheets.length, 'carriersOf: a file is reached once');
    const files = [...reaching].flatMap((each) =>
      each.path === undefined || INLINE_STYLE_TAG.test(each.code) ? [] : [projectRelative(each.path, projectPath)],
    );
    // The open file, or an inline block, among them: the rules are on the page whatever it names.
    if (files.length === reaching.size) {
      carriers.set(sheet.key, files);
    }
  }
  return carriers;
}

/** Whether the page holds a file's rules. True while either side is unknown. */
export function carriedToPage(carriers: Carriers | undefined, loaded: readonly string[] | undefined): boolean {
  if (carriers === undefined || loaded === undefined) {
    return true;
  }
  return carriers.some((file) => file === '' || loaded.some((sheet) => sheetPathIsSource(sheet, file)));
}

/** Whether two answers name the same files, in any order. */
export function sameLoadedSheets(left: readonly string[] | undefined, right: readonly string[] | undefined): boolean {
  if (left === undefined || right === undefined) {
    return left === right;
  }
  const known = new Set(left);
  return known.size === new Set(right).size && right.every((file) => known.has(file));
}
