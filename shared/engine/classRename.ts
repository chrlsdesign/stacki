// Renaming one class in a file's text, in the places classNames.ts reads classes from:
// the selectors of a stylesheet or a <style> block, the class attributes of markup, and
// the calls scripts add, remove and look classes up with.
//
// Only a place that can hold nothing but a class is edited. The same word elsewhere (a
// variable, a prop's value, a sentence) stays, and `mayStillName` says which files hold
// one that could have meant the class, for a person to look at. Pure: text in, text out.

import { assert } from '../core/assert';
import { classExpressionRenames, type ClassRename, type TextReplacement } from './classExpressionRename';
import { braceEnd, type ClassSourceKind } from '../page/classNames';

export type { ClassRename };

export interface RenamedText {
  readonly text: string;
  readonly count: number;
}

/** `text` with the class renamed everywhere it is certainly a class, and how many places that was. */
export function renameClassIn(text: string, kind: ClassSourceKind, rename: ClassRename): RenamedText {
  assert(rename.from !== rename.to, 'renameClassIn: the name changes');
  const edits =
    kind === 'stylesheet'
      ? selectorRenames(text, 0, rename)
      : [...markupRenames(text, rename), ...scriptRenames(text, rename), ...styleBlockRenames(text, rename)];
  return applyRenames(text, edits);
}

/** Whether a string in `text` is the class's name, or a selector holding it: it may mean the class, and nothing here can tell. */
export function mayStillName(text: string, name: string): boolean {
  const inSelector = classInSelector(name);
  for (const match of text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
    const value = match[2] ?? '';
    if (value.trim() === name || inSelector.test(value)) {
      return true;
    }
  }
  return false;
}

// Two readings can find one place (an attribute inside a script's template); it is edited once.
function applyRenames(text: string, edits: readonly TextReplacement[]): RenamedText {
  const byStart = new Map(edits.map((edit) => [edit.from, edit]));
  const sorted = [...byStart.values()].sort((left, right) => left.from - right.from);
  let out = '';
  let cursor = 0;
  for (const edit of sorted) {
    assert(edit.from >= cursor, 'applyRenames: edits do not overlap');
    assert(edit.to <= text.length, 'applyRenames: an edit is inside the text');
    out += text.slice(cursor, edit.from) + edit.text;
    cursor = edit.to;
  }
  return { text: out + text.slice(cursor), count: sorted.length };
}

const NAME_CHAR = '[\\w\\u0080-\\uFFFF\\\\-]';

function escaped(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function classInSelector(name: string): RegExp {
  return new RegExp(`(?<!\\\\)\\.${escaped(name)}(?!${NAME_CHAR})`);
}

// Everything in a stylesheet that can hold a dot without it being a class, at its own
// length so offsets hold: comments, strings, urls, and the names @layer and @import take.
function selectorsOnly(css: string): string {
  const blank = (match: string): string => ' '.repeat(match.length);
  return css
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/url\([^)]*\)/gi, blank)
    .replace(/(["'])(?:(?!\1)[^\\\n]|\\.)*\1/g, blank)
    .replace(/@(?:layer|import)\b[^{;]*/gi, blank);
}

function selectorRenames(css: string, base: number, rename: ClassRename): readonly TextReplacement[] {
  const plain = selectorsOnly(css);
  assert(plain.length === css.length, 'selectorRenames: blanking keeps every offset');
  return [...plain.matchAll(new RegExp(classInSelector(rename.from), 'g'))].map((match) => {
    const from = base + match.index + 1;
    return { from, to: from + rename.from.length, text: rename.to };
  });
}

function styleBlockRenames(text: string, rename: ClassRename): readonly TextReplacement[] {
  return [...text.matchAll(/(<style[^>]*>)([\s\S]*?)<\/style>/gi)].flatMap((match) =>
    selectorRenames(match[2] ?? '', match.index + (match[1] ?? '').length, rename),
  );
}

// `class`, `className`, and a component's own class props (`titleClass`, `inner-class`):
// an attribute called that holds classes.
const CLASS_ATTRIBUTE = '(?<![\\w-])(?:[\\w-]*(?:[a-z]Class|-class)|class)(?:Name|es)?';

function markupRenames(text: string, rename: ClassRename): readonly TextReplacement[] {
  const edits: TextReplacement[] = [];
  for (const match of text.matchAll(new RegExp(`${CLASS_ATTRIBUTE}\\s*=\\s*(["'])([^"']*)\\1`, 'g'))) {
    const from = match.index + match[0].length - 1 - (match[2] ?? '').length;
    edits.push(...wordRenames(match[2] ?? '', from, rename));
  }
  for (const match of text.matchAll(new RegExp(`${CLASS_ATTRIBUTE}(:list)?\\s*=\\s*\\{`, 'g'))) {
    const start = match.index + match[0].length;
    const code = text.slice(start, braceEnd(text, start));
    const found = classExpressionRenames(code, rename, match[1] === undefined ? 'string' : 'list');
    edits.push(...found.map((edit) => ({ ...edit, from: edit.from + start, to: edit.to + start })));
  }
  return edits;
}

function wordRenames(value: string, base: number, rename: ClassRename): readonly TextReplacement[] {
  return [...value.matchAll(/\S+/g)]
    .filter((match) => match[0] === rename.from)
    .map((match) => ({ from: base + match.index, to: base + match.index + rename.from.length, text: rename.to }));
}

// `classList.add('a', "b")` and its siblings, `className = 'a b'`, and the selectors
// querySelector, querySelectorAll, closest and matches take.
function scriptRenames(text: string, rename: ClassRename): readonly TextReplacement[] {
  const edits: TextReplacement[] = [];
  for (const match of text.matchAll(/(\bclassList\s*\.\s*(?:add|remove|toggle|replace|contains)\s*\()([^)]*)\)/g)) {
    const base = match.index + (match[1] ?? '').length;
    for (const literal of (match[2] ?? '').matchAll(/(["'`])([^"'`]*)\1/g)) {
      edits.push(...wordRenames(literal[2] ?? '', base + literal.index + 1, rename));
    }
  }
  for (const match of text.matchAll(/(\.className\s*\+?=\s*["'`])([^"'`]*)/g)) {
    edits.push(...wordRenames(match[2] ?? '', match.index + (match[1] ?? '').length, rename));
  }
  for (const match of text.matchAll(/(\b(?:querySelector(?:All)?|closest|matches)(?:<[^>()]*>)?\s*\(\s*)(["'`])((?:(?!\2)[^\\\n]|\\.)*)\2/g)) {
    edits.push(...selectorRenames(match[3] ?? '', match.index + (match[1] ?? '').length + 1, rename));
  }
  return edits;
}
