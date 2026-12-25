// Where a class expression writes one class: the value of `class:list={…}`, or of
// `class={…}` when it is an expression. Renaming a class edits exactly these places.
//
// Read the way classExpressionRemoval.ts reads it, and for the same reason: a string
// compared against (`kind === 'card'`) or a condition's test is not a class, however
// much it looks like one, so the code is walked as syntax and only the values it gives
// are renamed. What is computed when the page runs is left alone.

import type { SyntaxNode } from '@lezer/common';
import { assert } from '../core/assert';
import { CLASS_EXPRESSION_LIMITS, WRAP_OPEN, childrenOf, parseExpression, type ClassExpressionContext } from './classExpressionRemoval';

/** One piece of text to put in place of another, by offsets into the code that was read. */
export interface TextReplacement {
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

export interface ClassRename {
  readonly from: string;
  readonly to: string;
}

interface Walk {
  readonly text: string;
  readonly rename: ClassRename;
  readonly edits: TextReplacement[];
}

// The helpers that join class names, called the way class:list reads its value.
const CLASS_JOINERS: ReadonlySet<string> = new Set(['classnames', 'classNames', 'clsx', 'cn', 'cx', 'twJoin', 'twMerge']);
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

/** The edits that rename the class in `code`; none when the code does not parse or names it nowhere literally. */
export function classExpressionRenames(code: string, rename: ClassRename, context: ClassExpressionContext): readonly TextReplacement[] {
  assert(rename.from.length > 0, 'classExpressionRenames: the old class has a name');
  assert(rename.to.length > 0, 'classExpressionRenames: the new class has a name');
  if (code.length > CLASS_EXPRESSION_LIMITS.codeCharsMax) {
    return [];
  }
  const parsed = parseExpression(code);
  if (parsed === undefined) {
    return [];
  }
  const walk: Walk = { text: parsed.text, rename, edits: [] };
  visit(walk, parsed.root, context, 0);
  // Offsets into the code as given: the parse's own wrapper is not part of it.
  return walk.edits.map((edit) => ({ ...edit, from: edit.from - WRAP_OPEN.length, to: edit.to - WRAP_OPEN.length }));
}

function visit(walk: Walk, node: SyntaxNode, context: ClassExpressionContext, depth: number): void {
  if (depth > CLASS_EXPRESSION_LIMITS.depthMax) {
    return;
  }
  const next = depth + 1;
  switch (node.name) {
    case 'String':
      renameWords(walk, node.from + 1, node.to - 1);
      return;
    case 'TemplateString':
      visitTemplate(walk, node, next);
      return;
    case 'ParenthesizedExpression':
      for (const child of childrenOf(node)) {
        visit(walk, child, context, next);
      }
      return;
    case 'ConditionalExpression':
      // The test, first, is a condition: never a class.
      for (const child of childrenOf(node).slice(1)) {
        visit(walk, child, context, next);
      }
      return;
    case 'BinaryExpression':
      visitBinary(walk, node, context, next);
      return;
    case 'CallExpression':
      visitCall(walk, node, next);
      return;
    case 'ArrayExpression':
      if (context === 'list') {
        for (const child of childrenOf(node)) {
          visit(walk, child, context, next);
        }
      }
      return;
    case 'ObjectExpression':
      if (context === 'list') {
        for (const property of childrenOf(node).filter((child) => child.name === 'Property')) {
          renameKey(walk, property);
        }
      }
      return;
    default:
  }
}

function visitBinary(walk: Walk, node: SyntaxNode, context: ClassExpressionContext, depth: number): void {
  const [left, operator, right] = childrenOf(node);
  if (left === undefined || operator === undefined || right === undefined || operator.name !== 'LogicOp') {
    return;
  }
  // `cond && 'x'`: the left side only decides. `a || 'y'` and `a ?? 'y'`: either is the value.
  if (walk.text.slice(operator.from, operator.to) !== '&&') {
    visit(walk, left, context, depth);
  }
  visit(walk, right, context, depth);
}

function visitCall(walk: Walk, node: SyntaxNode, depth: number): void {
  const [callee, list] = childrenOf(node);
  if (callee === undefined || list === undefined || callee.name !== 'VariableName') {
    return;
  }
  if (CLASS_JOINERS.has(walk.text.slice(callee.from, callee.to))) {
    for (const argument of childrenOf(list)) {
      visit(walk, argument, 'list', depth);
    }
  }
}

function visitTemplate(walk: Walk, node: SyntaxNode, depth: number): void {
  let start = node.from + 1;
  for (const hole of childrenOf(node).filter((child) => child.name === 'Interpolation')) {
    renameWords(walk, start, hole.from);
    start = hole.to;
    for (const child of childrenOf(hole)) {
      visit(walk, child, 'string', depth);
    }
  }
  renameWords(walk, start, node.to - 1);
}

// A whole word between whitespace, quotes or the string's ends. A word touching a hole
// (`card-${size}`) is part of a longer name made when the page runs, so it is not this class.
function renameWords(walk: Walk, from: number, to: number): void {
  assert(from <= to, 'renameWords: a string ends after it starts');
  for (const match of walk.text.slice(from, to).matchAll(/\S+/g)) {
    const start = from + match.index;
    const end = start + match[0].length;
    const glued = walk.text.charAt(start - 1) === '}' || walk.text.startsWith('${', end);
    if (match[0] === walk.rename.from && !glued) {
      walk.edits.push({ from: start, to: end, text: walk.rename.to });
    }
  }
}

function renameKey(walk: Walk, property: SyntaxNode): void {
  const parts = childrenOf(property);
  const key = parts[0];
  if (key === undefined || parts.some((part) => part.name === 'ParamList')) {
    return;
  }
  if (key.name === 'String') {
    renameWords(walk, key.from + 1, key.to - 1);
    return;
  }
  if (key.name !== 'PropertyDefinition' || walk.text.slice(key.from, key.to) !== walk.rename.from) {
    return;
  }
  const name = IDENTIFIER.test(walk.rename.to) ? walk.rename.to : `'${walk.rename.to}'`;
  // `{ active }` is `{ active: active }`: the class changes its name, the variable does not.
  walk.edits.push({ from: key.from, to: key.to, text: parts.length === 1 ? `${name}: ${walk.rename.from}` : name });
}
