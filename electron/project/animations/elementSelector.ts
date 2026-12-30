// Whether a selector written in a script can be the element the person has selected. Only the element itself is known here,
// not the page around it, so `.card .title` is judged by its last part, and a part that depends on the page
// (`:first-child`) is not held against it.
import type { AnimatedElement } from '../../../shared/properties/animations/animationsContract';

const NAME = '(?:\\\\.|[\\w\\u0080-\\uffff-])+';
const PART = new RegExp(`([.#]?)(${NAME})|\\[\\s*(${NAME})\\s*(?:=\\s*(?:"([^"]*)"|'([^']*)'|(${NAME}))\\s*)?\\]|\\*|::?${NAME}(?:\\([^()]*\\))?`, 'y');

/** Undefined for a selector this does not read. */
export function elementMatches(selector: string, element: AnimatedElement): boolean | undefined {
  const answers = splitOutside(selector, ',').map((one) => {
    const last = splitOutside(one.trim().replace(/\s*[>+~]\s*/g, ' '), ' ').at(-1) ?? '';
    return compoundMatches(last, element);
  });
  if (answers.includes(true)) {
    return true;
  }
  return answers.includes(undefined) ? undefined : false;
}

function compoundMatches(compound: string, element: AnimatedElement): boolean | undefined {
  let matches = true;
  PART.lastIndex = 0;
  if (compound === '') {
    return undefined;
  }
  // Each turn reads at least one character, or stops.
  while (PART.lastIndex < compound.length) {
    const part = PART.exec(compound);
    if (part === null) {
      return undefined;
    }
    const [, mark, name, attribute, double, single, bare] = part;
    if (name !== undefined) {
      matches &&= nameMatches(mark, name.replace(/\\(.)/g, '$1'), element);
    } else if (attribute !== undefined) {
      const wanted = double ?? single ?? bare;
      const value = element.attributes[attribute];
      matches &&= value !== undefined && (wanted === undefined || value === wanted);
    }
  }
  return matches;
}

function nameMatches(mark: string | undefined, name: string, element: AnimatedElement): boolean {
  if (mark === '.') {
    return element.classes.includes(name);
  }
  if (mark === '#') {
    return element.attributes['id'] === name;
  }
  // A component's tag is its own business: only a known one can say no.
  return element.tag === undefined || element.tag.toLowerCase() === name.toLowerCase();
}

// Splits at a separator that is not inside brackets or a quoted value.
function splitOutside(text: string, separator: ',' | ' '): readonly string[] {
  const parts: string[] = [''];
  let depth = 0;
  let quote = '';
  for (const character of text) {
    if (quote !== '') {
      quote = character === quote ? '' : quote;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if ('[('.includes(character)) {
      depth += 1;
    } else if ('])'.includes(character)) {
      depth -= 1;
    } else if (depth === 0 && character === separator) {
      parts.push('');
      continue;
    }
    parts.push((parts.pop() ?? '') + character);
  }
  return parts;
}
