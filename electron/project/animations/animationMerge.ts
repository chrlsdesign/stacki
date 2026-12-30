// Adding to an animation that is already in one of the site's scripts, found by its `id`, whoever wrote it.
//
// What the effect brings goes into the call's own object: a property it does not have is added, and one it has is
// commented out above its new value, so the person can compare the two and take the old one back by hand. Nothing else in
// the file moves. An animation that is another element's, or that plays at another time, is refused: adding to it would
// change something the person is not looking at. The file is read and never run.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok } from '../../../shared/core/result';
import type { AnimationAddition, AnimationResult, AnimationTrigger } from '../../../shared/properties/animations/animationsContract';
import { animationProperties } from './animationScript';
import { elementMatches } from './elementSelector';
import { eolOf, parsed, visit } from './scriptSyntax';

/** The two names Anime.js has for one movement: a second one would fight the first. */
const SAME_PROPERTY: Readonly<Record<string, string>> = { translateX: 'x', translateY: 'y', translateZ: 'z' };
const HOVER_EVENTS: ReadonlySet<string> = new Set(['mouseenter', 'mouseover', 'pointerenter', 'pointerover']);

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
  const refused = refusal(file, call, addition);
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
  // Last first, so each edit's place is still where it was read; of two at one place (the comma, then the new lines), the
  // later one goes in first and ends up behind.
  const after = [...edits].sort((left, right) => left.start - right.start).reduceRight((text, edit) => splice(text, edit, start), before);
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
  return idUses({ ...script, source }, change.id) === 1 ? ok(source) : err('script-code');
}

interface AnimateCall {
  readonly call: ts.CallExpression;
  readonly targets: ts.Expression;
  readonly parameters: ts.ObjectLiteralExpression;
}

function objectsWithId(file: ts.SourceFile, id: string): readonly ts.ObjectLiteralExpression[] {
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
  if (parameters === undefined || another !== undefined || call === undefined || !ts.isCallExpression(call)) {
    return undefined;
  }
  const [targets, second] = call.arguments;
  const animates = ts.isIdentifier(call.expression) && call.expression.text === 'animate';
  return animates && targets !== undefined && second === parameters ? { call, targets, parameters } : undefined;
}

function refusal(file: ts.SourceFile, call: AnimateCall, addition: AnimationAddition): 'id-code' | 'id-element' | 'id-trigger' | undefined {
  const selector = selectorOf(file, call.targets);
  const matches = selector === undefined ? undefined : elementMatches(selector, addition.element);
  const trigger = triggerOf(file, call);
  if (matches === undefined || trigger === undefined) {
    return 'id-code'; // Which element, or when it plays, is worked out as the script runs.
  }
  if (!matches) {
    return 'id-element';
  }
  return trigger === addition.trigger ? undefined : 'id-trigger';
}

// The selector of `'.box'`, `document.querySelector('.box')`, `utils.$('.box')`, or a constant that is one of these.
function selectorOf(file: ts.SourceFile, targets: ts.Expression): string | undefined {
  const written = ts.isIdentifier(targets) ? constantValue(file, targets.text) : targets;
  if (written === undefined) {
    return undefined;
  }
  if (ts.isStringLiteralLike(written)) {
    return written.text;
  }
  if (!ts.isCallExpression(written)) {
    return undefined;
  }
  const name = ts.isPropertyAccessExpression(written.expression) ? written.expression.name.text : written.expression.getText(file);
  const [first] = written.arguments;
  const queries = name === 'querySelector' || name === 'querySelectorAll' || name === '$';
  return queries && first !== undefined && ts.isStringLiteralLike(first) ? first.text : undefined;
}

// Undefined also when two constants of the script share the name: which one is meant is not worked out here.
function constantValue(file: ts.SourceFile, name: string): ts.Expression | undefined {
  const values: (ts.Expression | undefined)[] = [];
  visit(file, (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      const constant = (ts.getCombinedNodeFlags(node) & ts.NodeFlags.Const) !== 0;
      values.push(constant ? node.initializer : undefined);
    }
  });
  return values.length === 1 ? values[0] : undefined;
}

function triggerOf(file: ts.SourceFile, { call, parameters }: AnimateCall): AnimationTrigger | undefined {
  const autoplay = valueOf(parameters, 'autoplay');
  if (autoplay === undefined || autoplay.kind === ts.SyntaxKind.TrueKeyword) {
    // Made as a pointer event arrives, or else as the page starts.
    return triggerOfEvents(eventsAround(call)) ?? 'load';
  }
  if (autoplay.kind === ts.SyntaxKind.FalseKeyword) {
    return triggerOfEvents(eventsPlaying(file, call));
  }
  const scrolls = ts.isCallExpression(autoplay) && autoplay.expression.getText(file) === 'onScroll';
  return scrolls ? 'view' : undefined;
}

function triggerOfEvents(events: readonly string[]): AnimationTrigger | undefined {
  if (events.some((event) => HOVER_EVENTS.has(event))) {
    return 'hover';
  }
  return events.includes('click') ? 'click' : undefined;
}

function eventsAround(call: ts.Node): readonly string[] {
  const events: string[] = [];
  // Climbs at most as far as the file, whose parent is undefined.
  for (let node: ts.Node | undefined = call.parent; node !== undefined; node = node.parent) {
    events.push(...eventOf(node));
  }
  return events;
}

// The events whose listeners name the variable the animation is kept in, within the block that variable lives in.
function eventsPlaying(file: ts.SourceFile, call: ts.CallExpression): readonly string[] {
  const declaration = call.parent;
  if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name)) {
    return [];
  }
  const name = declaration.name.text;
  let scope: ts.Node = declaration;
  while (!ts.isBlock(scope) && !ts.isSourceFile(scope)) {
    scope = scope.parent; // Ends at the file, which every node is in.
  }
  const events: string[] = [];
  visit(scope, (node) => {
    const event = eventOf(node);
    if (event.length > 0 && names(node, name)) {
      events.push(...event);
    }
  });
  return events;
}

function eventOf(node: ts.Node): readonly string[] {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'addEventListener') {
    return [];
  }
  const [event] = node.arguments;
  return event !== undefined && ts.isStringLiteralLike(event) ? [event.text] : [];
}

function names(root: ts.Node, name: string): boolean {
  let found = false;
  visit(root, (node) => {
    if (ts.isIdentifier(node) && node.text === name) {
      found = true;
    }
  });
  return found;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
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

function addition(file: ts.SourceFile, parameters: ts.ObjectLiteralExpression, last: ts.Node, lines: readonly string[]): Edit {
  const brace = parameters.end - 1;
  const at = brace - (/\s*$/.exec(file.text.slice(last.end, brace))?.[0].length ?? 0);
  if (!file.text.slice(parameters.getStart(file), brace).includes('\n')) {
    return { start: at, end: at, text: ` ${lines.join(', ')}` };
  }
  const lineBreak = eolOf(file.text) + indentAt(file.text, last.getStart(file));
  return { start: at, end: at, text: lines.map((line) => `${lineBreak}${line},`).join('') };
}

function replacement(file: ts.SourceFile, property: ts.Node, line: string): Edit {
  const start = property.getStart(file);
  const old = property.getText(file);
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
  // Going back and forth between two values leaves each in one comment, not a longer list every time.
  if (file.text.slice(property.getFullStart(), start).includes(comment)) {
    return { start, end: property.end, text: line };
  }
  return { start, end: property.end, text: `${comment}${alone || lineComments ? ownLine : ' '}${line}` };
}

function indentAt(source: string, position: number): string {
  const lineStart = source.lastIndexOf('\n', position - 1) + 1;
  return /^[ \t]*/.exec(source.slice(lineStart, position))?.[0] ?? '';
}

// The same value however it is spaced or quoted.
function plain(code: string): string {
  return code
    .replace(/["`]/g, "'")
    .replace(/\s+/g, '')
    .replace(/,(?=[}\]])/g, '');
}

function propertyName(name: ts.PropertyName): string | undefined {
  if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name)) {
    return undefined;
  }
  return SAME_PROPERTY[name.text] ?? name.text;
}

function valueOf(parameters: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const property of parameters.properties) {
    if (ts.isPropertyAssignment(property) && propertyName(property.name) === name) {
      return property.initializer;
    }
  }
  return undefined;
}
