// What a custom property's value is, for the kinds that are plain from how the value is written: a timing curve, a
// time, a shadow or a gradient. The Variables panel (electron/project/cssVarValues.ts) and the variable picker
// (src/features/style/model/projectResources.ts) both ask here, so one variable has one type and one icon in both.
//
// Read by syntax, not by `CSS.supports`: the panel's reader runs where there is no browser. A value this cannot tell is
// undefined, never a guess; `4px 8px` may be a padding, so two lengths are a shadow only beside a color or `inset`.

export type VariableValueKind = 'duration' | 'easing' | 'gradient' | 'shadow';

const EASING = /^(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|(?:cubic-bezier|steps|linear)\([^]*\))$/i;
const GRADIENT = /^(?:-(?:webkit|moz|o)-)?(?:repeating-)?(?:linear|radial|conic)-gradient\(/i;
const TIME = /^[+-]?(?:\d+\.?\d*|\.\d+)m?s$/i;
const MATH = /^(?:calc|min|max|clamp)\([^]*\)$/i;
const TIME_INSIDE = /(?:^|[^\w.-])[+-]?(?:\d+\.?\d*|\.\d+)m?s(?![\w%-])/i;
const LENGTH = /^[+-]?(?:0+(?:\.0+)?|(?:\d+\.?\d*|\.\d+)[a-z]+)$/i;
// A time, an angle and a resolution are numbers with a unit too, and no shadow holds one.
const NOT_LENGTH = /(?:\d|\.)(?:m?s|deg|rad|grad|turn|fr|dpi|dppx|dpcm|x)$/i;
const COLOR = /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark)\([^]*\))$/i;
const SHADOW_LENGTHS_MIN = 2;
const SHADOW_LENGTHS_MAX = 4;

/** The kind of `value`, a value with its `var()` references already followed where they can be. */
export function variableValueKind(value: string, isColorName: (word: string) => boolean): VariableValueKind | undefined {
  const text = value.trim();
  if (GRADIENT.test(text)) {
    return 'gradient';
  }
  const items = splitOutsideBrackets(text, ',');
  if (items.every((item) => EASING.test(item))) {
    return 'easing';
  }
  if (items.every(isTime)) {
    return 'duration';
  }
  return items.every((item) => isShadow(item, isColorName)) ? 'shadow' : undefined;
}

function isTime(item: string): boolean {
  return TIME.test(item) || (MATH.test(item) && TIME_INSIDE.test(item));
}

// `inset? <x> <y> <blur>? <spread>? <color>`, the color first or last. A `var()` still unread stands for the color.
function isShadow(item: string, isColorName: (word: string) => boolean): boolean {
  let lengths = 0;
  let insets = 0;
  let colors = 0;
  for (const token of splitOutsideBrackets(item, ' ')) {
    if (/^inset$/i.test(token)) {
      insets += 1;
    } else if (MATH.test(token) || (LENGTH.test(token) && !NOT_LENGTH.test(token))) {
      lengths += 1;
    } else if (COLOR.test(token) || /^var\(/i.test(token) || isColorName(token.toLowerCase())) {
      colors += 1;
    } else {
      return false;
    }
  }
  if (lengths < SHADOW_LENGTHS_MIN || lengths > SHADOW_LENGTHS_MAX) {
    return false;
  }
  return insets <= 1 && colors <= 1 && insets + colors > 0;
}

// The parts of `text` between separators that no bracket holds; a space separator is any run of whitespace.
function splitOutsideBrackets(text: string, separator: ',' | ' '): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (separator === ',' ? character === ',' : /\s/.test(character))) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  // An empty part between commas is a broken list, so it stays; between spaces it is only more space.
  return separator === ',' ? parts : parts.filter((part) => part !== '');
}
