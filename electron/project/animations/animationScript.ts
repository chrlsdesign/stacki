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
  type AnimationResult,
  type AnimationTrigger,
} from '../../../shared/properties/animations/animationsContract';

const PACKAGE = 'animejs';
const SELECTOR = new RegExp(`^\\[${ANIMATE_ATTRIBUTE}="([^"]+)"\\]$`);

// Sped up rather than left out: an element that starts invisible must still end visible.
const NEW_SCRIPT = `import { engine } from '${PACKAGE}';

// For people who ask their device for less motion, animations jump to their end.
if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  engine.speed = 1000;
}
`;

const EFFECT_LINES: Readonly<Record<AnimationEffect, readonly string[]>> = {
  'fade-in': ['opacity: { from: 0, to: 1 }'],
  'slide-up': ['opacity: { from: 0, to: 1 }', 'y: { from: 40, to: 0 }'],
  'slide-down': ['opacity: { from: 0, to: 1 }', 'y: { from: -40, to: 0 }'],
  'slide-left': ['opacity: { from: 0, to: 1 }', 'x: { from: 40, to: 0 }'],
  'slide-right': ['opacity: { from: 0, to: 1 }', 'x: { from: -40, to: 0 }'],
  'zoom-in': ['opacity: { from: 0, to: 1 }', 'scale: { from: 0.9, to: 1 }'],
  grow: ['scale: { from: 1, to: 1.05 }'],
  lift: ['y: { from: 0, to: -6 }'],
  tilt: ['rotate: { from: 0, to: 3 }'],
  fade: ['opacity: { from: 1, to: 0.7 }'],
};

interface FoundAnimation extends AnimationEntry {
  /** The top-level statement the call is in, with the comment above it. */
  readonly start: number;
  readonly end: number;
  /** The string literal of its `id`. */
  readonly idStart: number;
  readonly idEnd: number;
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
  const id = draft.id ?? animationId(draft.target, draft.effect, takenIds);
  const names = draft.trigger === 'view' ? ['animate', 'onScroll'] : ['animate'];
  const imported = withImports(source ?? NEW_SCRIPT, names);
  if (!imported.ok) {
    return imported;
  }
  const next = appended(imported.value, animationCode(draft, id));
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

/** The script with the animation `id` called `next` instead. Only the string itself changes. */
export function withAnimationId(
  source: string,
  change: { readonly id: string; readonly next: string },
  takenIds: ReadonlySet<string>,
): AnimationResult<string> {
  const found = findAnimations(source);
  if (!found.ok) {
    return found;
  }
  const entry = found.value.find((candidate) => candidate.id === change.id);
  if (entry === undefined) {
    return err('missing');
  }
  if (takenIds.has(change.next)) {
    return err('id-taken');
  }
  const renamed = `${source.slice(0, entry.idStart)}${quoted(change.next)}${source.slice(entry.idEnd)}`;
  const read = findAnimations(renamed);
  assert(read.ok, 'withAnimationId: what was written parses');
  assert(
    read.value.some((candidate) => candidate.id === change.next && candidate.start === entry.start),
    'withAnimationId: the new id reads back',
  );
  return ok(renamed);
}

/** Puts back code `withoutAnimation` took out. */
export function withCode(source: string, code: string): AnimationResult<string> {
  const next = appended(source, code);
  const read = findAnimations(next);
  return read.ok ? ok(next) : read;
}

function animationCode(draft: AnimationDraft, id: string): string {
  const selector = `[${ANIMATE_ATTRIBUTE}="${draft.target}"]`;
  const call = (last: readonly string[], timing: readonly string[]): string => {
    const lines = [`id: ${quoted(id)}`, ...EFFECT_LINES[draft.effect], ...timing, ...last];
    return `animate('${selector}', {\n${lines.map((line) => `  ${line},\n`).join('')}})`;
  };
  const entrance = ['duration: 800', "ease: 'out(3)'"];
  // Anime.js lets the animation made last take a property from an earlier one for good, even while it only waits for a
  // pointer: a heading that slides up on load and lifts on hover stopped sliding. `none` leaves the earlier one alone.
  const reaction = ['duration: 250', "ease: 'out(2)'", "composition: 'none'"];
  switch (draft.trigger) {
    case 'load':
      return `${call([], entrance)};`;
    case 'view':
      // As soon as its top edge enters: a later point is never reached by an element at the very end of the page.
      return `${call(["autoplay: onScroll({ enter: 'end start', leave: 'start end', sync: 'play none', repeat: false })"], entrance)};`;
    case 'hover':
      return block(call(['autoplay: false'], reaction), selector, [
        "element.addEventListener('mouseenter', () => animation.play());",
        "element.addEventListener('mouseleave', () => animation.reverse());",
      ]);
    case 'click':
      return block(
        call(['autoplay: false'], reaction),
        selector,
        ["element.addEventListener('click', () => {", '  open = !open;', '  open ? animation.play() : animation.reverse();', '});'],
        ['let open = false;'],
      );
    default: {
      const exhaustive: never = draft.trigger;
      return exhaustive;
    }
  }
}

// In a block of its own, so its names never meet another animation's.
function block(call: string, selector: string, listeners: readonly string[], state: readonly string[] = []): string {
  const lines = [
    `const animation = ${call};`,
    ...state,
    `for (const element of document.querySelectorAll('${selector}')) {`,
    ...listeners.map((line) => `  ${line}`),
    '}',
  ];
  return `{\n${lines.join('\n').replace(/^/gm, '  ')}\n}`;
}

// A person's own words as a string: single quotes as in the rest of the script, double ones around an apostrophe.
function quoted(id: string): string {
  if (id.includes("'") && !/["\\]/.test(id)) {
    return `"${id}"`;
  }
  return `'${id.replace(/[\\']/g, '\\$&')}'`;
}

function eolOf(source: string): string {
  return source.includes('\r\n') ? '\r\n' : '\n';
}

function appended(source: string, code: string): string {
  const eol = eolOf(source);
  const body = source.trimEnd();
  return `${body}${body === '' ? '' : eol + eol}${code.replace(/\r?\n/g, eol)}${eol}`;
}

function parsed(source: string): ts.SourceFile | undefined {
  const file = ts.createSourceFile('animations.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const { diagnostics } = ts.transpileModule(source, { fileName: 'animations.js', reportDiagnostics: true, compilerOptions: { allowJs: true } });
  return (diagnostics ?? []).length === 0 ? file : undefined;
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
function animationCall(node: ts.Node): (Omit<FoundAnimation, 'trigger' | 'start' | 'end'> & { readonly trigger: AnimationTrigger | undefined }) | undefined {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== 'animate') {
    return undefined;
  }
  const [targets, parameters] = node.arguments;
  if (targets === undefined || !ts.isStringLiteralLike(targets) || parameters === undefined || !ts.isObjectLiteralExpression(parameters)) {
    return undefined;
  }
  const target = SELECTOR.exec(targets.text)?.[1];
  const id = valueOf(parameters, 'id');
  if (target === undefined || id === undefined || !ts.isStringLiteralLike(id)) {
    return undefined;
  }
  return { id: id.text, idStart: id.getStart(), idEnd: id.end, target, trigger: ownTrigger(valueOf(parameters, 'autoplay')) };
}

function valueOf(parameters: ts.ObjectLiteralExpression, name: string): ts.Expression | undefined {
  for (const property of parameters.properties) {
    if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === name) {
      return property.initializer;
    }
  }
  return undefined;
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

// Every node once, without recursion: a script nests as deep as its author wrote it.
function visit(root: ts.Node, see: (node: ts.Node) => void): void {
  const pending: ts.Node[] = [root];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    see(node);
    const children: ts.Node[] = [];
    ts.forEachChild(node, (child) => void children.push(child));
    pending.push(...children.reverse());
  }
}
