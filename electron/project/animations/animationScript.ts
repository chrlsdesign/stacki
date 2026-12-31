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
  animationId,
  isAnimationTarget,
  type AnimationDraft,
  type AnimationEntry,
  type AnimationResult,
  type AnimationTrigger,
} from '../../../shared/properties/animations/animationsContract';
import { loops, movingCallOf, targetsOf, valueOf } from './animationCalls';
import {
  animationProperties,
  appended,
  block,
  callCode,
  NEW_SCRIPT,
  pointerCode,
  quoted,
  scrollLine,
  SELECTOR,
  selectorFor,
  splitOptions,
  staggerLines,
  targetsCode,
  unlessReduced,
  withImports,
} from './animationCode';
import { eolOf, parsed, visit } from './scriptSyntax';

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
  const imported = withImports(source ?? NEW_SCRIPT, code);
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
  const { container, effect, order, parts, scroll: play, trigger } = draft;
  const selector = selectorFor(draft.target);
  const reacts = trigger === 'hover' || trigger === 'click';
  // The parts of an element move and are remade, so the element itself is watched for them.
  const scroll = scrollLine({ container, watched: parts === undefined ? undefined : selector, play });
  const autoplay = reacts ? ['autoplay: false'] : trigger === 'view' ? [scroll] : [];
  const lines = [`id: ${quoted(id)}`, ...animationProperties(trigger, effect), ...staggerLines(parts, order), ...autoplay];
  const call = callCode('animate', targetsCode(selector, parts), lines);
  if (parts === 'lines') {
    // Its lines are other elements each time the text wraps anew, so the split makes the animation, again for each.
    return `splitText('${selector}', ${splitOptions(parts, effect)}).addEffect((text) =>\n${call.replace(/^/gm, '  ')},\n);`;
  }
  const split = parts === 'words' || parts === 'chars' ? [`const text = splitText('${selector}', ${splitOptions(parts, effect)});`] : [];
  if (trigger === 'loop') {
    return unlessReduced(block([...split, `${call};`]));
  }
  if (!reacts) {
    return split.length === 0 ? `${call};` : block([...split, `${call};`]);
  }
  return block([...split, `const animation = ${call};`, ...pointerCode(trigger, selector, 'animation')]);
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

export function commentedStart(source: string, statement: ts.Statement): number {
  const comments = ts.getLeadingCommentRanges(source, statement.getFullStart()) ?? [];
  // Only a comment touching the statement is about it; the file's own heading stands apart.
  const last = comments.at(-1);
  const start = statement.getStart();
  return last !== undefined && !/\n\s*\n/.test(source.slice(last.end, start)) ? last.pos : start;
}

// `animate('[data-animate="…"]', { id: '…', … })`, or a timeline's step like it; undefined for any other code.
function animationCall(node: ts.Node): { readonly id: string; readonly target: string; readonly trigger: AnimationTrigger | undefined } | undefined {
  const call = movingCallOf(node);
  if (call === undefined) {
    return undefined;
  }
  const target = SELECTOR.exec(targetsOf(call.targets)?.selector ?? '')?.[1];
  const id = valueOf(call.parameters, 'id');
  if (target === undefined || id === undefined || !ts.isStringLiteralLike(id)) {
    return undefined;
  }
  const trigger = loops(call) ? 'loop' : ownTrigger(valueOf(call.timeline?.parameters ?? call.parameters, 'autoplay'));
  return { id: id.text, target, trigger };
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
