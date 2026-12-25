// Plain math typed into a value field: `190/16rem` becomes `11.875rem` when the
// field commits, the way Webflow's fields do it, so nobody leaves for a calculator.
//
// Only numbers joined by `+ - * /` count, with at most one unit between them all:
// the unit names what the answer is in, wherever it was typed. Everything else is
// CSS and is left exactly as written: calc(), var(), keywords, lists (`10px -5px`),
// two different units, and a slash where the property gives the slash a meaning of
// its own (`aspect-ratio: 16/9`, `grid-area: 1 / 3`).

import { assert } from '../../../../shared/core/assert';
import { isNumericUnit } from './numberStep';
import { parseImportant, withImportant } from './styleDisplay';

export type SizeMath =
  /** Not plain math: the text is CSS, and stays as typed. */
  | { readonly kind: 'none' }
  /** The worked-out value, with the text's `!important` if it had one. */
  | { readonly kind: 'result'; readonly text: string }
  /** Plain math with no answer a field could hold: a division by zero. */
  | { readonly kind: 'impossible' };

type Operator = '+' | '-' | '*' | '/';

interface Operand {
  readonly amount: number;
  readonly unit: string;
  /** What joins this operand to the one before it; undefined for the first. */
  readonly operator: Operator | undefined;
}

const NONE: SizeMath = { kind: 'none' };
// The panel's own number precision (numberStep.ts): 1/16rem is exact, float dust is not kept.
const DECIMAL_FACTOR = 1e5;
// From here String() writes an exponent (`1e+21`), and rounding above has long stopped being exact.
const MAGNITUDE_MAX = 1e15;
const OPERAND = /([-+]?(?:\d+\.?\d*|\.\d+))([a-z%]*)/iy;
const OPERATOR = /(\s*)([-+*/])(\s*)/y;

// Properties whose value can hold a `/` between any two of its parts.
const SLASH_PROPERTIES: ReadonlySet<string> = new Set([
  'aspect-ratio',
  'background',
  'border-image',
  'container',
  'font',
  'grid',
  'grid-area',
  'grid-column',
  'grid-row',
  'grid-template',
  'mask',
  'mask-border',
  'offset',
]);

/** The plain math in `text`, worked out for `prop` (undefined, or a `--name`, when any value could belong there). */
export function sizeMath(text: string, prop: string | undefined): SizeMath {
  const { value, important } = parseImportant(text);
  const operands = readOperands(value);
  if (operands === undefined || operands.length < 2) {
    return NONE;
  }
  const units = operands.map((operand) => operand.unit).filter((unit) => unit !== '');
  const unit = units[0] ?? '';
  if (units.some((other) => other.toLowerCase() !== unit.toLowerCase())) {
    return NONE; // 10px + 1rem has no single answer without knowing the page.
  }
  if (isCssAsTyped(operands, prop)) {
    return NONE;
  }
  const amount = Math.round(evaluate(operands) * DECIMAL_FACTOR) / DECIMAL_FACTOR;
  if (!Number.isFinite(amount)) {
    return { kind: 'impossible' };
  }
  if (Math.abs(amount) >= MAGNITUDE_MAX) {
    return NONE;
  }
  // Adding zero turns -0 into 0, which is how CSS is written.
  const answer = `${amount + 0}${unit}`;
  assert(readOperands(answer)?.length === 1, 'sizeMath: the answer is one number with its unit');
  return { kind: 'result', text: withImportant({ value: answer, important }) };
}

/**
 * What a field commits. `before` is its text when the edit began: text nobody
 * changed is never rewritten, and math with no answer puts it back, so a division
 * by zero writes nothing broken.
 */
export function committedText(typed: string, before: string, prop: string | undefined): string {
  if (typed === before) {
    return typed;
  }
  const math = sizeMath(typed, prop);
  switch (math.kind) {
    case 'none':
      return typed;
    case 'result':
      return math.text;
    case 'impossible':
      return before;
    default: {
      const exhaustive: never = math;
      return exhaustive;
    }
  }
}

// The operands and what joins them, or undefined when the text holds anything else.
// Each pass moves past at least one digit, so the text's own length bounds the loop.
function readOperands(value: string): readonly Operand[] | undefined {
  const operands: Operand[] = [];
  let at = 0;
  let operator: Operator | undefined;
  while (at < value.length) {
    OPERAND.lastIndex = at;
    const operand = OPERAND.exec(value);
    if (operand === null) {
      return undefined;
    }
    const unit = operand[2] ?? '';
    if (!isNumericUnit(unit)) {
      return undefined;
    }
    operands.push({ amount: Number(operand[1]), unit, operator });
    assert(OPERAND.lastIndex > at, 'readOperands: an operand takes at least one character');
    at = OPERAND.lastIndex;
    if (at === value.length) {
      return operands;
    }
    OPERATOR.lastIndex = at;
    const joint = OPERATOR.exec(value);
    operator = joint === null ? undefined : operatorOf(joint);
    if (operator === undefined) {
      return undefined;
    }
    at = OPERATOR.lastIndex;
  }
  // Empty, or ending in an operator: a value still being typed.
  return undefined;
}

function operatorOf(joint: RegExpExecArray): Operator | undefined {
  const symbol = joint[2];
  if (symbol === '*' || symbol === '/') {
    return symbol;
  }
  if (symbol === '+' || symbol === '-') {
    // `10px -5px` is two values, the second one negative; `10px - 5px` and `10px-5px` subtract.
    const isSign = joint[1] !== '' && joint[3] === '';
    return isSign ? undefined : symbol;
  }
  return undefined;
}

// Whether the text already means something to CSS where it was typed, so it must stay.
function isCssAsTyped(operands: readonly Operand[], prop: string | undefined): boolean {
  const slashed = operands.some((operand) => operand.operator === '/');
  // `10px / 5px` is a corner's two radii; `190/16rem` has a side with no unit, so it is not.
  const lengthsSlashed = slashed && operands.every((operand) => operand.unit !== '' || operand.amount === 0);
  if (prop === undefined || prop.startsWith('--')) {
    // A variable can hold a ratio, a date or a radius pair: only math that names a size is worked out.
    return lengthsSlashed || operands.every((operand) => operand.unit === '');
  }
  const name = prop.replace(/^-(?:webkit|moz)-/, '');
  if (name === 'border-radius') {
    return lengthsSlashed;
  }
  return slashed && SLASH_PROPERTIES.has(name);
}

// Products first, then sums, left to right.
function evaluate(operands: readonly Operand[]): number {
  let sum = 0;
  let product = 0;
  for (const { amount, operator } of operands) {
    if (operator === '*') {
      product *= amount;
    } else if (operator === '/') {
      product /= amount;
    } else {
      sum += product;
      product = operator === '-' ? -amount : amount;
    }
  }
  return sum + product;
}
