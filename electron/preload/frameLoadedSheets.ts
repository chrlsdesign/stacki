// Which files the page's styles came from, for the Style panel: it reads every stylesheet of the project, and only
// the page knows which of them it loads (src/features/style/model/loadedSheets.ts).
import { assert } from '../../shared/core/assert';

// A stylesheet the site's build bundled. It holds the rules of files it does not name.
const BUNDLED = /\/_astro\//;

/**
 * The file of each stylesheet the page holds: the dev server's id of a `<style>`, or the path of a `<link>`.
 * Undefined when a bundled stylesheet hides which files it was made from.
 */
export function loadedSheetFiles(document: Document): readonly string[] | undefined {
  const files = new Set<string>();
  const elements = document.querySelectorAll('style[data-vite-dev-id], link[rel~="stylesheet"][href]');
  for (const element of Array.from(elements)) {
    const file = element.getAttribute('data-vite-dev-id') ?? linkedFile(element.getAttribute('href') ?? '', document.baseURI);
    if (file === undefined) {
      continue;
    }
    if (BUNDLED.test(file)) {
      return undefined;
    }
    files.add(file);
  }
  assert(files.size <= elements.length, 'loadedSheetFiles: at most one file per stylesheet');
  return [...files];
}

function linkedFile(href: string, base: string): string | undefined {
  try {
    return decodeURIComponent(new URL(href, base).pathname);
  } catch {
    return undefined; // A malformed address names no file of the project.
  }
}
