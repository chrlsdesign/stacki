// Reads one thing out of a failed deploy tool's error output: the file Cloudflare refused for its size. That output is
// otherwise dropped, because third-party hooks may print credentials, so the person only learned that Wrangler had
// stopped, and one large video cost an afternoon. Only the two sentences Wrangler itself prints are recognized
// (read from Wrangler 3.114 and 4.177), and only the file's path leaves here, never a line of the log. Another wording
// falls back to the general failure.
import { stripVTControlCharacters } from 'node:util';
import { assert } from '../../shared/core/assert';
import { described, type Described } from '../../shared/properties/i18n/messageRef';

/** Wrangler ends with its error, so the end of the output is enough however much a build logged before it. */
export const ERROR_TAIL_CHARS_MAX = 65_536;

/** The end of the output so far with the next piece of it added. */
export function errorTail(tail: string, chunk: string): string {
  const next = (tail + chunk).slice(-ERROR_TAIL_CHARS_MAX);
  assert(next.length <= ERROR_TAIL_CHARS_MAX, 'Kept error output stays bounded');
  return next;
}

// Workers names the file by its full path; Pages names it inside the build folder.
const WORKERS_REFUSAL = /Cloudflare Workers supports assets with sizes of up to [^\n]+?\. We found a file ([^\n]+) with a size of [\d.,]+ \w+\./;
const PAGES_REFUSAL = /Pages only supports files up to [^\n]+ in size\s*\n\s*([^\n]+) is [\d.,]+ \w+ in size/;

export function fileTooLarge(root: string, errorOutput: string): Described | undefined {
  const output = stripVTControlCharacters(errorOutput).replaceAll('\r\n', '\n');
  const file = (WORKERS_REFUSAL.exec(output) ?? PAGES_REFUSAL.exec(output))?.[1];
  return file === undefined ? undefined : described('publish.command.fileTooLarge', { file: siteFileName(root, file) });
}

// A path inside the site is shown from the site's folder; the copy a publish is built in means nothing to the person.
function siteFileName(root: string, file: string): string {
  const folder = `${slashed(root).replace(/\/+$/, '')}/`;
  const name = slashed(file);
  if (name.startsWith(folder)) {
    return name.slice(folder.length);
  }
  const absolute = name.startsWith('/') || /^[a-z]:\//i.test(name);
  return absolute ? name.slice(name.lastIndexOf('/') + 1) : name;
}

function slashed(file: string): string {
  return file.replaceAll('\\', '/');
}
