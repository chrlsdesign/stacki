// Renaming a class everywhere the project uses it, and duplicating a class's own styles
// under a new name: what the selector field's class menu does, as in Webflow.
//
// A class is kept nowhere but in the text: the rules that style it, the elements that
// carry it and the scripts that look it up. A rename that missed one would leave an
// element unstyled with nothing saying so, so every file is read and rewritten in memory
// first, and the files are written together or not at all (writeSelectorChanges).
import * as path from 'node:path';
import type { Rule } from 'postcss';
import selectorParser from 'postcss-selector-parser';
import { assert } from '../../shared/core/assert';
import { err, ok, type Result } from '../../shared/core/result';
import { classNamesIn, isWritableClassName, type ClassSourceKind } from '../../shared/page/classNames';
import { mayStillName, renameClassIn, type ClassRename } from '../../shared/engine/classRename';
import type { ClassEditResult } from '../../shared/properties/classEdits';
import { refusal, type PropertyError } from '../../shared/properties/propertyErrors';
import type { SelectorFileChange } from '../../shared/properties/selectorUsage';
import { readSource } from '../lib/mainLimits';
import { toPosix } from '../lib/mainHelpers';
import { runSliced, type SlicedWork } from '../lib/slicedWork';
import { writeSelectorChanges } from './selectorRemoval';
import { cssFileRegion, parseCss, readAstroSheet, type StyleRegion } from './selectorSheets';

/** A file that can hold classes, by its absolute path (electron/project/classSourceFiles.ts). */
export interface ClassFile {
  readonly path: string;
  readonly kind: ClassSourceKind;
}

interface SourceFile {
  readonly rel: string;
  readonly kind: ClassSourceKind;
  readonly text: string;
}

/** Renames a class in every file of the project, or refuses and changes none. */
export async function renameClass(root: string, rename: ClassRename, files: readonly ClassFile[]): Promise<Result<ClassEditResult, PropertyError>> {
  if (!isWritableClassName(rename.from) || !isWritableClassName(rename.to)) {
    return err(refusal('bad-name', 'props.classEdit.badName', { name: rename.to }));
  }
  if (rename.from === rename.to) {
    return ok({ changes: [], mentions: [] });
  }
  const sources = await runSliced(sourcesSliced(root, files));
  if (sources.some((source) => classNamesIn(source.text, source.kind).includes(rename.to))) {
    // Two classes would become one, and nothing could tell them apart again.
    return err(refusal('taken', 'props.classEdit.taken', { name: rename.to }));
  }
  const changes: SelectorFileChange[] = [];
  const mentions: string[] = [];
  for (const source of sources) {
    const renamed = renameClassIn(source.text, source.kind, rename);
    if (renamed.count > 0) {
      changes.push({ rel: source.rel, before: source.text, after: renamed.text });
    }
    if (mayStillName(renamed.text, rename.from)) {
      mentions.push(source.rel);
    }
  }
  return written(root, { changes, mentions });
}

export interface ClassDuplicate {
  /** The chip's classes: `card`, or `card` and `is-dark` for a combo, whose last class is the one duplicated. */
  readonly classes: readonly string[];
  readonly to: string;
  /** The open file, project-relative: a scoped `<style>` styles its own file only, so no other file's is copied. */
  readonly openFile: string | undefined;
}

/** Copies the rules written for exactly these classes, states and queries included, to the new name. */
export async function duplicateClass(root: string, request: ClassDuplicate, files: readonly ClassFile[]): Promise<Result<ClassEditResult, PropertyError>> {
  assert(request.classes.length > 0, 'duplicateClass: a class is named');
  if (!isWritableClassName(request.to)) {
    return err(refusal('bad-name', 'props.classEdit.badName', { name: request.to }));
  }
  const sources = await runSliced(sourcesSliced(root, files));
  if (sources.some((source) => copyTaken(source, request))) {
    return err(refusal('taken', 'props.classEdit.taken', { name: request.to }));
  }
  const changes: SelectorFileChange[] = [];
  for (const source of sources) {
    const after = withCopies(source, request);
    if (after !== source.text) {
      changes.push({ rel: source.rel, before: source.text, after });
    }
  }
  return written(root, { changes, mentions: [] });
}

// The open file's element already carries the new name (it takes it before its styles are
// copied), so there only a rule for the name says that it is another class's.
function copyTaken(source: SourceFile, request: ClassDuplicate): boolean {
  if (source.rel !== request.openFile) {
    return classNamesIn(source.text, source.kind).includes(request.to);
  }
  return copyRegions(source, request).some((region) => classNamesIn(region.text, 'stylesheet').includes(request.to));
}

function written(root: string, result: ClassEditResult): Result<ClassEditResult, PropertyError> {
  const outcome = writeSelectorChanges(root, result.changes, 'after');
  return outcome.ok ? ok(result) : outcome;
}

function* sourcesSliced(root: string, files: readonly ClassFile[]): SlicedWork<readonly SourceFile[]> {
  const out: SourceFile[] = [];
  for (const file of files) {
    // A file that cannot be read stops the edit (it may use the class): the error reaches the panel.
    out.push({ rel: toPosix(path.relative(root, file.path)), kind: file.kind, text: readSource(file.path) });
    yield;
  }
  return out;
}

function withCopies(source: SourceFile, request: ClassDuplicate): string {
  let out = source.text;
  // Last region first, so an earlier region's offsets still hold.
  for (const region of [...copyRegions(source, request)].sort((left, right) => right.start - left.start)) {
    const text = regionWithCopies(region.text, request);
    out = out.slice(0, region.start) + text + out.slice(region.start + region.text.length);
  }
  return out;
}

function copyRegions(source: SourceFile, request: ClassDuplicate): readonly StyleRegion[] {
  if (/\.css$/i.test(source.rel)) {
    return [cssFileRegion(source.rel, source.text)];
  }
  if (!/\.astro$/i.test(source.rel)) {
    return [];
  }
  return readAstroSheet(source.rel, source.text).regions.filter((region) => region.scope === 'global' || source.rel === request.openFile);
}

function regionWithCopies(css: string, request: ClassDuplicate): string {
  let parsed: ReturnType<typeof parseCss>;
  try {
    parsed = parseCss(css);
  } catch {
    // Broken CSS styles nothing the panel could show, so there is nothing of the class's to copy.
    return css;
  }
  const copies: { readonly at: number; readonly text: string }[] = [];
  parsed.root.walkRules((rule) => {
    const selector = copiedSelector(rule, request);
    const start = rule.source?.start?.offset;
    const end = rule.source?.end?.offset;
    if (selector === undefined || start === undefined || end === undefined) {
      return;
    }
    const from = parsed.original(start);
    const to = parsed.original(end);
    const indent = /[ \t]*$/.exec(css.slice(0, from))?.[0] ?? '';
    const gap = rule.parent?.type === 'root' ? '\n\n' : '\n';
    copies.push({ at: to, text: `${gap}${indent}${selector}${css.slice(from + rule.selector.length, to)}` });
  });
  let out = css;
  for (const copy of copies.sort((left, right) => right.at - left.at)) {
    out = out.slice(0, copy.at) + copy.text + out.slice(copy.at);
  }
  return out;
}

// The rule's selectors written for the duplicated classes and nothing else (states and
// pseudo-elements stay: `.card:hover` is the card's own), renamed; undefined when none is.
// A nested rule goes with the rule it is written in, so only outer rules are asked.
function copiedSelector(rule: Rule, request: ClassDuplicate): string | undefined {
  if (rule.parent?.type === 'rule') {
    return undefined;
  }
  const last = request.classes.at(-1);
  const wanted = new Set(request.classes);
  const out: string[] = [];
  selectorParser((root) => {
    root.each((item) => {
      const classes = item.nodes.filter((node) => node.type === 'class');
      const own = item.nodes.every((node) => node.type === 'class' || node.type === 'pseudo');
      if (!own || classes.length !== wanted.size || !classes.every((node) => wanted.has(node.value))) {
        return;
      }
      for (const node of classes) {
        if (node.value === last) {
          node.value = request.to;
        }
      }
      out.push(item.toString().trim());
    });
  }).processSync(rule.selector);
  return out.length === 0 ? undefined : out.join(', ');
}
