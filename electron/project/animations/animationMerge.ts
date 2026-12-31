// Adding to an animation that is already in one of the site's scripts, found by its `id`, whoever wrote it.
//
// What the effect brings goes into the call's own object: a property it does not have is added, and one it has is
// commented out above its new value, so the person can compare the two and take the old one back by hand. Nothing else in
// the file moves. An animation that is another element's, or that plays at another time, is refused: adding to it would
// change something the person is not looking at. The file is read and never run.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok } from '../../../shared/core/result';
import type { AnimationAddition, AnimationResult } from '../../../shared/properties/animations/animationsContract';
import { animateCallOf, movingTrigger, propertyName, targetsOf, valueOf, type AnimateCall } from './animationCalls';
import { animationProperties } from './animationCode';
import { elementMatches } from './elementSelector';
import { eolOf, parsed, visit } from './scriptSyntax';

export interface ScriptText {
  readonly name: string;
  readonly source: string;
}

/** The parameters of one animation as they were and as they are now: what undo and redo put back. */
export interface MergedAnimation {
  readonly source: string;
  readonly before: string;
  readonly after: string;
}

/** How many things in the script have this `id`: more than one, or a script that does not parse, cannot be added to. */
export function idUses(script: ScriptText, id: string): number | 'unreadable' {
  const file = parsed(script.source, script.name);
  return file === undefined ? 'unreadable' : objectsWithId(file, id).length;
}

export function mergeAnimation(script: ScriptText, addition: AnimationAddition): AnimationResult<MergedAnimation> {
  const file = parsed(script.source, script.name);
  const call = file === undefined ? undefined : animateCall(file, addition.id);
  if (file === undefined || call === undefined) {
    return err('id-code');
  }
  // The mask is cut where the text is split, which is not in the animation's own object.
  const refused = addition.effect === 'mask-up' ? 'id-code' : refusal(call, addition);
  if (refused !== undefined) {
    return err(refused);
  }
  const edits = mergeEdits(file, call.parameters, animationProperties(addition.trigger, addition.effect));
  if (edits === 'overridden') {
    return err('id-code');
  }
  if (edits.length === 0) {
    return err('id-same');
  }
  const start = call.parameters.getStart(file);
  const before = script.source.slice(start, call.parameters.end);
  const after = withEdits(before, edits, start);
  const source = script.source.slice(0, start) + after + script.source.slice(call.parameters.end);
  assert(idUses({ ...script, source }, addition.id) === 1, 'mergeAnimation: what was written parses, and is still that animation');
  return ok({ source, before, after });
}

/** The script with one animation's parameters swapped for others it had, refused when they have changed since. */
export function withParameters(script: ScriptText, change: { readonly id: string; readonly from: string; readonly to: string }): AnimationResult<string> {
  const file = parsed(script.source, script.name);
  const call = file === undefined ? undefined : animateCall(file, change.id);
  if (file === undefined || call === undefined) {
    return err('missing');
  }
  const start = call.parameters.getStart(file);
  if (script.source.slice(start, call.parameters.end) !== change.from) {
    return err('changed');
  }
  const source = script.source.slice(0, start) + change.to + script.source.slice(call.parameters.end);
  const uses = idUses({ ...script, source }, change.id);
  // None when what is put back is the animation as it was before it had an id.
  return uses === 0 || uses === 1 ? ok(source) : err('script-code');
}

export function objectsWithId(file: ts.SourceFile, id: string): readonly ts.ObjectLiteralExpression[] {
  const found: ts.ObjectLiteralExpression[] = [];
  visit(file, (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const value = valueOf(node, 'id');
      if (value !== undefined && ts.isStringLiteralLike(value) && value.text === id) {
        found.push(node);
      }
    }
  });
  return found;
}

// Undefined for an id that names a timeline, one of its steps or a scroll observer: those have no properties of their own.
function animateCall(file: ts.SourceFile, id: string): AnimateCall | undefined {
  const [parameters, another] = objectsWithId(file, id);
  const call = parameters?.parent;
  if (another !== undefined || call === undefined) {
    return undefined;
  }
  const animates = animateCallOf(call);
  return animates?.parameters === parameters ? animates : undefined;
}

function refusal(call: AnimateCall, addition: AnimationAddition): 'id-code' | 'id-element' | 'id-trigger' | undefined {
  const targets = targetsOf(call.targets);
  const matches = targets === undefined ? undefined : elementMatches(targets.selector, addition.element);
  const trigger = movingTrigger({ ...call, timeline: undefined });
  if (matches === undefined || trigger === undefined) {
    return 'id-code'; // Which element, or when it plays, is worked out as the script runs.
  }
  // The letters of a heading are not the heading: an effect for the one would not be seen as the other's.
  if (!matches || targets?.parts !== addition.parts) {
    return 'id-element';
  }
  return trigger === addition.trigger ? undefined : 'id-trigger';
}

/** A change to a piece of a script, by its places in the file. */
export interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

// Last first, so each edit's place is still where it was read; of two at one place (a comma, then new lines), the later one
// goes in first and ends up behind.
export function withEdits(text: string, edits: readonly Edit[], offset: number): string {
  return [...edits].sort((left, right) => left.start - right.start).reduceRight((changed, edit) => splice(changed, edit, offset), text);
}

function splice(text: string, edit: Edit, offset: number): string {
  return text.slice(0, edit.start - offset) + edit.text + text.slice(edit.end - offset);
}

// `overridden`: a `...spread` after a property could set it again, so a new value there might do nothing.
function mergeEdits(file: ts.SourceFile, parameters: ts.ObjectLiteralExpression, lines: readonly string[]): readonly Edit[] | 'overridden' {
  const { properties } = parameters;
  const edits: Edit[] = [];
  const added: string[] = [];
  for (const line of lines) {
    const name = line.slice(0, line.indexOf(':'));
    // The last of a repeated property is the one that counts.
    const index = properties.map((property) => (property.name === undefined ? undefined : propertyName(property.name))).lastIndexOf(name);
    const property = properties[index];
    if (property === undefined) {
      added.push(line);
    } else if (plain(property.getText(file)) !== plain(line)) {
      if (properties.slice(index).some((later) => ts.isSpreadAssignment(later))) {
        return 'overridden';
      }
      edits.push(replacement(file, property, line));
    }
  }
  const last = properties.at(-1);
  if (added.length === 0 || last === undefined) {
    return edits;
  }
  if (!properties.hasTrailingComma) {
    edits.push({ start: last.end, end: last.end, text: ',' });
  }
  return [...edits, addition(file, parameters, last, added)];
}

export function addition(file: ts.SourceFile, parameters: ts.ObjectLiteralExpression, last: ts.Node, lines: readonly string[]): Edit {
  const brace = parameters.end - 1;
  const at = brace - (/\s*$/.exec(file.text.slice(last.end, brace))?.[0].length ?? 0);
  if (!file.text.slice(parameters.getStart(file), brace).includes('\n')) {
    return { start: at, end: at, text: ` ${lines.join(', ')}` };
  }
  const lineBreak = eolOf(file.text) + indentAt(file.text, last.getStart(file));
  return { start: at, end: at, text: lines.map((line) => `${lineBreak}${line},`).join('') };
}

/** The property commented out, with `line` below it when something takes its place. */
export function replacement(file: ts.SourceFile, property: ts.Node, line: string | undefined): Edit {
  const start = property.getStart(file);
  // On its own, a comment takes the comma with it.
  const end = line === undefined ? property.end + (/^\s*,/.exec(file.text.slice(property.end))?.[0].length ?? 0) : property.end;
  const old = file.text.slice(start, end);
  const indent = indentAt(file.text, start);
  const ownLine = eolOf(file.text) + indent;
  const alone = file.text.slice(0, start).endsWith(`\n${indent}`);
  // A comment inside the old value would end a block comment early.
  const lineComments = old.includes('*/');
  const comment = lineComments
    ? old
        .split(/\r?\n/)
        .map((part) => `// ${part}`)
        .join(eolOf(file.text))
    : `/* ${old} */`;
  if (line === undefined) {
    return { start, end, text: lineComments ? comment + ownLine : comment };
  }
  // Going back and forth between two values leaves each in one comment, not a longer list every time.
  if (file.text.slice(property.getFullStart(), start).includes(comment)) {
    return { start, end, text: line };
  }
  return { start, end, text: `${comment}${alone || lineComments ? ownLine : ' '}${line}` };
}

export function indentAt(source: string, position: number): string {
  const lineStart = source.lastIndexOf('\n', position - 1) + 1;
  return /^[ \t]*/.exec(source.slice(lineStart, position))?.[0] ?? '';
}

// The same value however it is spaced or quoted.
export function plain(code: string): string {
  return code
    .replace(/["`]/g, "'")
    .replace(/\s+/g, '')
    .replace(/,(?=[}\]])/g, '');
}
