// A list layer (one shadow, one background image) that is nothing but a reference to a variable.

/** `text` when it is one `var()` and nothing else, fallback included; undefined otherwise. */
export function wholeVariableOf(text: string): string | undefined {
  const value = text.trim();
  if (!/^var\(\s*--[^\s,()]+\s*(?:,|\)$)/i.test(value)) {
    return undefined;
  }
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    const character = value.charAt(index);
    if (character === '(') {
      depth += 1;
    } else if (character === ')') {
      depth -= 1;
      if (depth === 0) {
        // The bracket that closes the var() must end the text: `var(--a) var(--b)` is two values.
        return index === value.length - 1 ? value : undefined;
      }
    }
  }
  return undefined;
}

/** The name in a whole-variable layer, without its hyphens: how the layer's row is labelled. */
export const wholeVariableName = (variable: string): string => /--([^\s,()]+)/.exec(variable)?.[1] ?? variable;
