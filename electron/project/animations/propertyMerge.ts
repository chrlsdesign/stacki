// Changing what an animation is without losing what a person made of it: the properties Stacki wrote for the old choice
// make way for those of the new one, a value that was tuned since is kept in a comment, and everything else stays.
//
// Told apart by comparing three texts of a property: what Stacki writes for the old choice, for the new one, and what the
// code says now. Where the code still says the old one, nobody touched it.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { propertyName } from './animationCalls';
import { addition, plain, replacement, withEdits, type Edit } from './animationMerge';

export interface PropertyChange {
  /** What Stacki writes for the choice as it was, one property each. */
  readonly before: readonly string[];
  readonly after: readonly string[];
  /** Properties that go although Stacki never wrote them, as those of an effect the tab does not know. */
  readonly replaces?: readonly string[];
}

/** The object literal with the change made, or undefined where a spread further down has the last word on a property. */
export function withProperties(code: string, change: PropertyChange): string | undefined {
  const before = new Map(change.before.map((line) => [nameOf(line), line]));
  const after = new Map(change.after.map((line) => [nameOf(line), line]));
  let changed = code;
  const added: string[] = [];
  for (const [name, line] of after) {
    const old = before.get(name);
    if (old !== undefined && plain(old) === plain(line)) {
      continue; // The choice says the same of it as before, so it stays as it is now, tuned or not.
    }
    const next = withProperty(changed, name, { old, line });
    if (next === 'absent') {
      added.push(line);
    } else if (next === 'overridden') {
      return undefined;
    } else {
      changed = next;
    }
  }
  const leaving = new Set([...before.keys(), ...(change.replaces ?? [])].filter((name) => !after.has(name)));
  for (const name of leaving) {
    // The new properties go where the first of the old ones was, so an effect stays in one place.
    const line = added.length > 0 && isUntouched(changed, name, before.get(name)) ? added.splice(0).join(separatorIn(changed, name)) : undefined;
    const next = withProperty(changed, name, { old: before.get(name), line });
    if (next === 'overridden') {
      return undefined;
    }
    changed = next === 'absent' ? changed : next;
  }
  return added.length === 0 ? changed : withAdded(changed, added);
}

type Outcome = 'absent' | 'overridden';

// One property for another, or for nothing. A value nobody touched goes; one that was tuned stays in a comment.
function withProperty(code: string, name: string, { old, line }: { readonly old: string | undefined; readonly line: string | undefined }): string | Outcome {
  const { file, object } = read(code);
  const at = indexIn(object, name);
  const property = object.properties[at];
  if (property === undefined) {
    return 'absent';
  }
  if (object.properties.slice(at).some((later) => ts.isSpreadAssignment(later))) {
    return 'overridden';
  }
  const text = plain(property.getText(file));
  if (line !== undefined && text === plain(line)) {
    return code;
  }
  if (old === undefined || text !== plain(old)) {
    return edited(code, [replacement(file, property, line)]);
  }
  return edited(code, [line === undefined ? removal(file, property) : { start: property.getStart(file), end: property.end, text: line }]);
}

function isUntouched(code: string, name: string, old: string | undefined): boolean {
  const { file, object } = read(code);
  const property = object.properties[indexIn(object, name)];
  return property !== undefined && old !== undefined && plain(property.getText(file)) === plain(old);
}

// What stands between two properties: a new line where this one has its own.
function separatorIn(code: string, name: string): string {
  const { file, object } = read(code);
  const start = object.properties[indexIn(object, name)]?.getStart(file) ?? 0;
  const line = /\r?\n[ \t]*$/.exec(file.text.slice(0, start))?.[0];
  return `,${line ?? ' '}`;
}

// With its comma, and with its line when nothing else is on it.
function removal(file: ts.SourceFile, property: ts.Node): Edit {
  const { text } = file;
  const start = property.getStart(file);
  const comma = /^\s*,/.exec(text.slice(property.end))?.[0];
  if (comma === undefined) {
    // The last one, with no comma of its own: the one before it is the last now.
    return { start: start - (/,\s*$/.exec(text.slice(0, start))?.[0].length ?? 0), end: property.end, text: '' };
  }
  const end = property.end + comma.length;
  const lineStart = /\r?\n[ \t]*$/.exec(text.slice(0, start))?.index;
  if (lineStart !== undefined && /^[ \t]*\r?\n/.test(text.slice(end))) {
    return { start: lineStart, end, text: '' };
  }
  return { start, end: end + (/^[ \t]*/.exec(text.slice(end))?.[0].length ?? 0), text: '' };
}

function withAdded(code: string, lines: readonly string[]): string {
  const { file, object } = read(code);
  const last = object.properties.at(-1);
  if (last === undefined) {
    return `{ ${lines.join(', ')} }`;
  }
  const comma = object.properties.hasTrailingComma ? [] : [{ start: last.end, end: last.end, text: ',' }];
  return edited(code, [...comma, addition(file, object, last, lines)]);
}

const WRAPPED = 1; // The bracket in front, without which a script that is an object literal is a block.

function read(code: string): { readonly file: ts.SourceFile; readonly object: ts.ObjectLiteralExpression } {
  const file = ts.createSourceFile('parameters.ts', `(${code})`, ts.ScriptTarget.Latest, true);
  const [statement] = file.statements;
  const wrapped = statement !== undefined && ts.isExpressionStatement(statement) ? statement.expression : undefined;
  const object = wrapped !== undefined && ts.isParenthesizedExpression(wrapped) ? wrapped.expression : undefined;
  assert(object !== undefined, 'read: a script in brackets');
  assert(ts.isObjectLiteralExpression(object), 'read: the parameters are an object literal');
  return { file, object };
}

function edited(code: string, edits: readonly Edit[]): string {
  return withEdits(code, edits, WRAPPED);
}

// The last of a repeated property is the one that counts.
function indexIn(object: ts.ObjectLiteralExpression, name: string): number {
  return object.properties.map((property) => (property.name === undefined ? undefined : propertyName(property.name))).lastIndexOf(name);
}

function nameOf(line: string): string {
  const colon = line.indexOf(':');
  assert(colon > 0, 'nameOf: a line is a name and a value');
  return line.slice(0, colon).replace(/^'(.*)'$/, '$1');
}
