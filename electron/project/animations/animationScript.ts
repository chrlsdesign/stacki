// The text of an animation script (shared/properties/animations/animationsContract.ts): reads which animations it has,
// adds one, and takes one out. Pure: the file is read and written by animationFiles.ts.
//
// Every animation Stacki adds is one top-level statement, so taking it out is taking that statement out and nothing
// else in the file moves. The call itself is written the way the Anime.js editor can change and save it: a literal
// selector, a literal `id` and literal values (node_modules/@animatorkit/editor/docs/agents.md in the site). The file is
// read as JavaScript and never run, so what the person or the editor changed in it since is read as it now is.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok } from '../../../shared/core/result';
import {
  ANIMATE_ATTRIBUTE,
  animationId,
  isAnimationTarget,
  type AnimationDraft,
  type AnimationEffect,
  type AnimationEntry,
  type AnimationParts,
  type AnimationResult,
  type AnimationTrigger,
} from '../../../shared/properties/animations/animationsContract';
import { animateCallOf, targetsOf, valueOf } from './animationCalls';
import { eolOf, parsed, visit } from './scriptSyntax';

const PACKAGE = 'animejs';
const ANIME_NAMES = ['animate', 'onScroll', 'splitText', 'stagger'] as const;
const SELECTOR = new RegExp(`^\\[${ANIMATE_ATTRIBUTE}="([^"]+)"\\]$`);

// Sped up rather than left out: an element that starts invisible must still end visible.
const NEW_SCRIPT = `import { engine } from '${PACKAGE}';

// For people who ask their device for less motion, animations jump to their end.
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  engine.speed = 1000;
}
`;

// What moves. Every value is one the Anime.js editor can change: a number, a unit string or a list of keyframes.
const EFFECT_LINES: Readonly<Record<AnimationEffect, readonly string[]>> = {
  'fade-in': ['opacity: { from: 0, to: 1 }'],
  'slide-up': ['opacity: { from: 0, to: 1 }', 'y: { from: 40, to: 0 }'],
  'slide-down': ['opacity: { from: 0, to: 1 }', 'y: { from: -40, to: 0 }'],
  'slide-left': ['opacity: { from: 0, to: 1 }', 'x: { from: 40, to: 0 }'],
  'slide-right': ['opacity: { from: 0, to: 1 }', 'x: { from: -40, to: 0 }'],
  'zoom-in': ['opacity: { from: 0, to: 1 }', 'scale: { from: 0.9, to: 1 }'],
  'zoom-out': ['opacity: { from: 0, to: 1 }', 'scale: { from: 1.1, to: 1 }'],
  'pop-in': ['opacity: { from: 0, to: 1 }', 'scale: { from: 0.6, to: 1 }'],
  'bounce-in': ['opacity: { from: 0, to: 1 }', 'y: { from: -60, to: 0 }'],
  'rotate-in': ['opacity: { from: 0, to: 1 }', 'rotate: { from: -8, to: 0 }'],
  // Without a perspective the browser draws the turn flat, as a squash.
  'flip-in': ['opacity: { from: 0, to: 1 }', 'perspective: { from: 800, to: 800 }', 'rotateX: { from: -80, to: 0 }'],
  'blur-in': ['opacity: { from: 0, to: 1 }', "filter: { from: 'blur(12px)', to: 'blur(0px)' }"],
  grow: ['scale: { from: 1, to: 1.05 }'],
  shrink: ['scale: { from: 1, to: 0.95 }'],
  lift: ['y: { from: 0, to: -6 }'],
  nudge: ['x: { from: 0, to: 6 }'],
  tilt: ['rotate: { from: 0, to: 3 }'],
  spin: ['rotate: { from: 0, to: 360 }'],
  shake: ['x: [{ from: 0, to: -6 }, { to: 6 }, { to: -4 }, { to: 0 }]'],
  fade: ['opacity: { from: 1, to: 0.7 }'],
};

interface Timing {
  readonly duration: number;
  readonly ease: string;
}

const ENTRANCE_TIMING: Timing = { duration: 800, ease: 'out(3)' };
const REACTION_TIMING: Timing = { duration: 250, ease: 'out(2)' };

// The effects that are not themselves at their trigger's own pace: a pop is its overshoot, a bounce its landings.
const EFFECT_TIMING: Readonly<Partial<Record<AnimationEffect, Timing>>> = {
  'pop-in': { duration: 600, ease: 'outBack' },
  'bounce-in': { duration: 1000, ease: 'outBounce' },
  spin: { duration: 600, ease: 'inOut(2)' },
  shake: { duration: 400, ease: 'inOut(2)' },
};

// How long after one part the next one starts. Close enough that a line of letters is one movement.
const STAGGER_MS: Readonly<Record<AnimationParts, number>> = { children: 100, lines: 100, words: 60, chars: 30 };

// Anime.js lets the animation made last take a property from an earlier one for good, even while it only waits for a
// pointer: a heading that slides up on load and lifts on hover stopped sliding. `none` leaves the earlier one alone.
const REACTION_COMPOSITION = "composition: 'none'";

/** What an effect writes in an animation, one property each: what moves, then its timing. */
export function animationProperties(trigger: AnimationTrigger, effect: AnimationEffect): readonly string[] {
  const reacts = trigger === 'hover' || trigger === 'click';
  const { duration, ease } = EFFECT_TIMING[effect] ?? (reacts ? REACTION_TIMING : ENTRANCE_TIMING);
  return [...EFFECT_LINES[effect], `duration: ${duration}`, `ease: '${ease}'`, ...(reacts ? [REACTION_COMPOSITION] : [])];
}

interface FoundAnimation extends AnimationEntry {
  /** The top-level statement the call is in, with the comment above it. */
  readonly start: number;
  readonly end: number;
}

export function animationsIn(source: string): AnimationResult<readonly AnimationEntry[]> {
  const found = findAnimations(source);
  return found.ok ? ok(found.value.map(({ id, target, trigger }) => ({ id, target, trigger }))) : found;
}

/** The script with one more animation. `source` is undefined for a script not made yet; `takenIds` are the site's. */
export function withAnimation(
  source: string | undefined,
  draft: AnimationDraft,
  takenIds: ReadonlySet<string>,
): AnimationResult<{ readonly source: string; readonly id: string }> {
  assert(isAnimationTarget(draft.target), 'withAnimation: the target is safe in a selector');
  if (draft.id !== undefined && takenIds.has(draft.id)) {
    return err('id-taken');
  }
  const id = draft.id ?? animationId(draft, takenIds);
  const code = animationCode(draft, id);
  const imported = withImports(
    source ?? NEW_SCRIPT,
    ANIME_NAMES.filter((name) => code.includes(`${name}(`)),
  );
  if (!imported.ok) {
    return imported;
  }
  const next = appended(imported.value, code);
  const read = findAnimations(next);
  assert(read.ok, 'withAnimation: what was written parses');
  assert(
    read.value.some((entry) => entry.id === id && entry.trigger === draft.trigger),
    'withAnimation: the animation reads back as it was asked for',
  );
  return ok({ source: next, id });
}

/** The script without the animation `id`, and the code taken out. */
export function withoutAnimation(source: string, id: string): AnimationResult<{ readonly source: string; readonly code: string }> {
  const found = findAnimations(source);
  if (!found.ok) {
    return found;
  }
  const entry = found.value.find((candidate) => candidate.id === id);
  if (entry === undefined) {
    return err('missing');
  }
  if (found.value.some((other) => other !== entry && other.start < entry.end && entry.start < other.end)) {
    return err('script-code'); // Hand-written code that holds several animations: only its author can take one out.
  }
  const code = source.slice(entry.start, entry.end);
  const before = source.slice(0, entry.start).trimEnd();
  const after = source.slice(entry.end).trimStart();
  const eol = eolOf(source);
  return ok({ source: [before, after].filter((part) => part !== '').join(eol + eol) + (after === '' ? eol : ''), code });
}

/** Puts back code `withoutAnimation` took out. */
export function withCode(source: string, code: string): AnimationResult<string> {
  const next = appended(source, code);
  const read = findAnimations(next);
  return read.ok ? ok(next) : read;
}

function animationCode(draft: AnimationDraft, id: string): string {
  const { parts, trigger } = draft;
  const selector = selectorFor(draft.target);
  const reacts = trigger === 'hover' || trigger === 'click';
  const stagger = parts === undefined ? [] : [`delay: stagger(${STAGGER_MS[parts]})`];
  const autoplay = reacts ? ['autoplay: false'] : trigger === 'view' ? [scrollLine(selector, draft)] : [];
  const lines = [`id: ${quoted(id)}`, ...animationProperties(trigger, draft.effect), ...stagger, ...autoplay];
  const call = `animate(${targetsCode(selector, parts)}, {\n${lines.map((line) => `  ${line},\n`).join('')}})`;
  if (parts === 'lines') {
    // Its lines are other elements each time the text wraps anew, so the split makes the animation, again for each.
    return `splitText('${selector}', { lines: true, words: false }).addEffect((text) =>\n${call.replace(/^/gm, '  ')},\n);`;
  }
  const split = parts === 'words' || parts === 'chars' ? [`const text = splitText('${selector}', { ${parts}: true });`] : [];
  if (!reacts) {
    return split.length === 0 ? `${call};` : block([...split, `${call};`]);
  }
  const made = [...split, `const animation = ${call};`];
  return block(
    trigger === 'hover' ? [...made, ...listening(selector, HOVER_LISTENERS)] : [...made, 'let open = false;', ...listening(selector, CLICK_LISTENERS)],
  );
}

const HOVER_LISTENERS = [
  "element.addEventListener('mouseenter', () => animation.play());",
  "element.addEventListener('mouseleave', () => animation.reverse());",
];
const CLICK_LISTENERS = ["element.addEventListener('click', () => {", '  open = !open;', '  open ? animation.play() : animation.reverse();', '});'];

function selectorFor(target: string): string {
  return `[${ANIMATE_ATTRIBUTE}="${target}"]`;
}

/** Whether a selector is one Stacki writes, which names one element of a page and nothing else. */
export function isOwnSelector(selector: string): boolean {
  return SELECTOR.test(selector);
}

function targetsCode(selector: string, parts: AnimationParts | undefined): string {
  switch (parts) {
    case undefined:
      return `'${selector}'`;
    case 'children':
      return `'${selector} > *'`;
    case 'lines':
    case 'words':
    case 'chars':
      return `text.${parts}`;
    default: {
      const exhaustive: never = parts;
      return exhaustive;
    }
  }
}

// As soon as its top edge enters: a later point is never reached by an element at the very end of the page. The parts of an
// element move and are remade, so the element itself is watched for them.
function scrollLine(selector: string, { container, parts }: AnimationDraft): string {
  const watched = parts === undefined ? '' : `target: '${selector}', `;
  const within = container === undefined ? '' : `container: '${container}', `;
  return `autoplay: onScroll({ ${within}${watched}enter: 'end start', leave: 'start end', sync: 'play none', repeat: false })`;
}

// In a block of its own, so its names never meet another animation's.
function block(lines: readonly string[]): string {
  return `{\n${lines.join('\n').replace(/^/gm, '  ')}\n}`;
}

function listening(selector: string, listeners: readonly string[]): readonly string[] {
  return [`for (const element of document.querySelectorAll('${selector}')) {`, ...listeners.map((line) => `  ${line}`), '}'];
}

// A person's own words as a string: single quotes as in the rest of the script, double ones around an apostrophe.
export function quoted(id: string): string {
  if (id.includes("'") && !/["\\]/.test(id)) {
    return `"${id}"`;
  }
  return `'${id.replace(/[\\']/g, '\\$&')}'`;
}

function appended(source: string, code: string): string {
  const eol = eolOf(source);
  const body = source.trimEnd();
  return `${body}${body === '' ? '' : eol + eol}${code.replace(/\r?\n/g, eol)}${eol}`;
}

// Each name is imported from the package under its own name, added to the first import that can take it.
function withImports(source: string, names: readonly string[]): AnimationResult<string> {
  const file = parsed(source);
  if (file === undefined) {
    return err('script-code');
  }
  const present = new Set<string>();
  let bindings: ts.NamedImports | undefined;
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== PACKAGE) {
      continue;
    }
    const named = statement.importClause?.namedBindings;
    if (named !== undefined && ts.isNamedImports(named)) {
      bindings ??= named;
      for (const element of named.elements) {
        if (element.propertyName === undefined) {
          present.add(element.name.text);
        }
      }
    }
  }
  const missing = names.filter((name) => !present.has(name));
  if (missing.length === 0) {
    return ok(source);
  }
  if (missing.some((name) => declares(file, name))) {
    return err('script-code'); // The name means something else here.
  }
  if (bindings === undefined) {
    return ok(`import { ${missing.join(', ')} } from '${PACKAGE}';${eolOf(source)}${source}`);
  }
  const all = [...missing, ...bindings.elements.map((element) => element.getText(file))].sort((left, right) => left.localeCompare(right));
  return ok(`${source.slice(0, bindings.getStart(file))}{ ${all.join(', ')} }${source.slice(bindings.end)}`);
}

function declares(file: ts.SourceFile, name: string): boolean {
  let found = false;
  visit(file, (node) => {
    const declared = ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isImportSpecifier(node) || ts.isImportClause(node);
    if (declared && node.name !== undefined && ts.isIdentifier(node.name) && node.name.text === name) {
      found = true;
    }
  });
  return found;
}

function findAnimations(source: string): AnimationResult<readonly FoundAnimation[]> {
  const file = parsed(source);
  if (file === undefined) {
    return err('script-code');
  }
  const found: FoundAnimation[] = [];
  for (const statement of file.statements) {
    visit(statement, (node) => {
      const call = animationCall(node);
      if (call !== undefined) {
        found.push({ ...call, trigger: call.trigger ?? listenerTrigger(statement), start: commentedStart(source, statement), end: statement.end });
      }
    });
  }
  return ok(found);
}

function commentedStart(source: string, statement: ts.Statement): number {
  const comments = ts.getLeadingCommentRanges(source, statement.getFullStart()) ?? [];
  // Only a comment touching the statement is about it; the file's own heading stands apart.
  const last = comments.at(-1);
  const start = statement.getStart();
  return last !== undefined && !/\n\s*\n/.test(source.slice(last.end, start)) ? last.pos : start;
}

// `animate('[data-animate="…"]', { id: '…', … })`, or undefined for any other code.
function animationCall(node: ts.Node): { readonly id: string; readonly target: string; readonly trigger: AnimationTrigger | undefined } | undefined {
  const call = animateCallOf(node);
  if (call === undefined) {
    return undefined;
  }
  const target = SELECTOR.exec(targetsOf(call.targets)?.selector ?? '')?.[1];
  const id = valueOf(call.parameters, 'id');
  if (target === undefined || id === undefined || !ts.isStringLiteralLike(id)) {
    return undefined;
  }
  return { id: id.text, target, trigger: ownTrigger(valueOf(call.parameters, 'autoplay')) };
}

// What the call says about when it plays; undefined when something else starts it.
function ownTrigger(autoplay: ts.Expression | undefined): AnimationTrigger | undefined {
  if (autoplay === undefined) {
    return 'load';
  }
  if (autoplay.kind === ts.SyntaxKind.FalseKeyword) {
    return undefined;
  }
  return ts.isCallExpression(autoplay) ? 'view' : 'load';
}

function listenerTrigger(statement: ts.Statement): AnimationTrigger {
  let trigger: AnimationTrigger = 'hover';
  visit(statement, (node) => {
    if (ts.isStringLiteralLike(node) && node.text === 'click') {
      trigger = 'click';
    }
  });
  return trigger;
}
