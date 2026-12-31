// Timelines in an animation script: which there are, and one step more or less in one of them.
//
// A timeline Stacki makes is a block of its own: the constant that holds it, a statement for each step in the order they
// play, and `init()`, which draws the first frame of all of them. A step goes after the last one, so it also goes in a
// timeline the person wrote as a constant. The file is read and never run.
import ts from 'typescript';
import { assert } from '../../../shared/core/assert';
import { err, ok } from '../../../shared/core/result';
import {
  animationId,
  type AnimationResult,
  type AnimationTimeline,
  type StepStart,
  type TimelineStep,
} from '../../../shared/properties/animations/animationsContract';
import { movingCallOf, timelineOf, triggerOf, valueOf, type TimelineCall } from './animationCalls';
import {
  animationProperties,
  appended,
  block,
  callCode,
  NEW_SCRIPT,
  pointerCode,
  quoted,
  scrollLine,
  selectorFor,
  splitOptions,
  staggerLines,
  targetsCode,
  withImports,
} from './animationCode';
import type { MergedAnimation, ScriptText } from './animationMerge';
import { eolOf, parsed, visit } from './scriptSyntax';

/** What puts a step on a timeline or changes it, unlike `init()` and `play()`, which come after them all. */
const BUILDING: ReadonlySet<string> = new Set(['add', 'set', 'label', 'call', 'sync']);

// Written as the time from the end (`<`) or the start (`<<`) of the step before.
const POSITIONS: Readonly<Record<StepStart, string>> = { after: '', overlap: ", '<-=400'", with: ", '<<'" };

export function timelineId({ parameters }: Pick<TimelineCall, 'parameters'>): string | undefined {
  const written = parameters === undefined ? undefined : valueOf(parameters, 'id');
  return written !== undefined && ts.isStringLiteralLike(written) ? written.text : undefined;
}

/** The timelines a step can be added to. */
export function timelinesIn(script: ScriptText): readonly AnimationTimeline[] {
  const file = script.source.includes('createTimeline') ? parsed(script.source, script.name) : undefined;
  return file === undefined
    ? []
    : timelineCalls(file).flatMap((timeline) => {
        const id = timelineId(timeline);
        const trigger = triggerOf(timeline);
        return id === undefined || trigger === undefined || placeOf(timeline) === undefined ? [] : [{ id, script: script.name, trigger }];
      });
}

/** The script with a step more, in a new timeline or after the last step of one it has. */
export function withStep(
  script: { readonly name: string; readonly source: string | undefined },
  step: TimelineStep,
  takenIds: ReadonlySet<string>,
): AnimationResult<MergedAnimation & { readonly id: string }> {
  const { timeline } = step;
  const id = step.id ?? animationId(step, takenIds);
  if (takenIds.has(id) || (timeline.kind === 'new' && (takenIds.has(timeline.id) || timeline.id === id))) {
    return err('id-taken');
  }
  if (timeline.kind === 'new') {
    const code = timelineCode(step, timeline.id, id);
    const imported = withImports(script.source ?? NEW_SCRIPT, code);
    if (!imported.ok) {
      return imported;
    }
    const source = appended(imported.value, code);
    assert(
      timelinesIn({ ...script, source }).some((made) => made.id === timeline.id && made.trigger === step.trigger),
      'withStep: the timeline reads back',
    );
    return ok({ source, id, before: '', after: code.replace(/\n/g, eolOf(source)) });
  }
  const imported = withImports(script.source ?? '', stepCode(step, id, { name: '', start: timeline.start }));
  if (!imported.ok) {
    return imported;
  }
  const source = imported.value;
  const file = parsed(source, script.name);
  const found = file === undefined ? undefined : timelineCalls(file).find((call) => timelineId(call) === timeline.id);
  const place = found === undefined ? undefined : placeOf(found);
  if (found === undefined || place === undefined) {
    return err('id-code');
  }
  if (triggerOf(found) !== step.trigger) {
    return err('id-trigger');
  }
  const eol = eolOf(source);
  const code = stepCode(step, id, { name: place.name, start: timeline.start }).replace(/\n/g, eol + place.indent);
  const before = source.slice(place.start, place.end);
  const after = `${before}${eol}${place.indent}${code}`;
  return ok({ id, source: source.slice(0, place.start) + after + source.slice(place.end), before, after });
}

/** The script without the step `id`; a timeline left with no step goes with it. */
export function withoutStep(script: ScriptText, id: string): AnimationResult<MergedAnimation> {
  const { source } = script;
  const file = parsed(source, script.name);
  if (file === undefined) {
    return err('script-code');
  }
  const calls: { readonly statement: ts.Statement; readonly timeline: TimelineCall }[] = [];
  visit(file, (node) => {
    const moving = movingCallOf(node);
    const written = moving === undefined ? undefined : valueOf(moving.parameters, 'id');
    if (moving?.timeline !== undefined && written !== undefined && ts.isStringLiteralLike(written) && written.text === id) {
      // A step in a chain of others is its author's to take out.
      const alone =
        ts.isExpressionStatement(node.parent) && ts.isPropertyAccessExpression(moving.call.expression) && ts.isIdentifier(moving.call.expression.expression);
      calls.push(...(alone ? [{ statement: node.parent, timeline: moving.timeline }] : []));
    }
  });
  const [step, another] = calls;
  const place = step === undefined ? undefined : placeOf(step.timeline);
  if (step === undefined || another !== undefined || place === undefined) {
    return err('script-code');
  }
  if (place.steps.length === 1 && ts.isBlock(place.holder) && ts.isSourceFile(place.holder.parent)) {
    const before = place.holder.getText(file);
    const swapped = withSwap(script, { from: before, to: '' });
    return swapped.ok ? ok({ source: swapped.value, before, after: '' }) : swapped;
  }
  const before = source.slice(place.start, place.end);
  const start = step.statement.getFullStart();
  const after = source.slice(place.start, start) + source.slice(step.statement.end, place.end);
  return ok({ source: source.slice(0, place.start) + after + source.slice(place.end), before, after });
}

/** Undo and redo: one piece of a script for the other it was, nothing being a statement that is not there. */
export function withSwap({ name, source }: ScriptText, { from, to }: { readonly from: string; readonly to: string }): AnimationResult<string> {
  if (from === '') {
    return checked(name, appended(source, to));
  }
  const at = source.indexOf(from);
  if (at < 0 || source.includes(from, at + 1)) {
    return err('changed');
  }
  const [before, after] = [source.slice(0, at), source.slice(at + from.length)];
  if (to !== '') {
    return checked(name, before + to + after);
  }
  const eol = eolOf(source);
  const rest = [before.trimEnd(), after.trimStart()].filter((part) => part !== '').join(eol + eol);
  return checked(name, rest + (after.trim() === '' ? eol : ''));
}

function checked(name: string, source: string): AnimationResult<string> {
  return parsed(source, name) === undefined ? err('script-code') : ok(source);
}

function timelineCode(step: TimelineStep, timeline: string, id: string): string {
  const { container, scroll: play, trigger } = step;
  const selector = selectorFor(step.target);
  const reacts = trigger === 'hover' || trigger === 'click';
  const autoplay = reacts ? ['autoplay: false'] : trigger === 'view' ? [scrollLine({ container, watched: selector, play })] : [];
  const made = `const timeline = createTimeline({ ${[`id: ${quoted(timeline)}`, ...autoplay].join(', ')} });`;
  // One that waits for a pointer starts from how the element looks, so it has no first frame to draw.
  const ready = reacts ? pointerCode(trigger, selector, 'timeline') : ['timeline.init();'];
  return block([made, stepCode(step, id, { name: 'timeline', start: 'after' }), ...ready]);
}

function stepCode(step: TimelineStep, id: string, place: { readonly name: string; readonly start: StepStart }): string {
  const { effect, order, parts, trigger } = step;
  const selector = selectorFor(step.target);
  const split = parts === 'words' || parts === 'chars' ? `splitText('${selector}', ${splitOptions(parts, effect)}).${parts}` : targetsCode(selector, parts);
  const lines = [`id: ${quoted(id)}`, ...animationProperties(trigger, effect), ...staggerLines(parts, order)];
  return `${callCode(`${place.name}.add`, split, lines, POSITIONS[place.start])};`;
}

function timelineCalls(file: ts.SourceFile): readonly TimelineCall[] {
  const found: TimelineCall[] = [];
  visit(file, (node) => {
    const timeline = ts.isCallExpression(node) && ts.isIdentifier(node.expression) ? timelineOf(node) : undefined;
    if (timeline !== undefined) {
      found.push(timeline);
    }
  });
  return found;
}

interface TimelinePlace {
  readonly name: string;
  /** From the statement that makes the timeline to the end of the last one that builds it. */
  readonly start: number;
  readonly end: number;
  readonly indent: string;
  readonly holder: ts.Block | ts.SourceFile;
  readonly steps: readonly ts.Statement[];
}

// Undefined for a timeline that no constant holds: there is no name to add a step to.
function placeOf({ call }: Pick<TimelineCall, 'call'>): TimelinePlace | undefined {
  let made: ts.Node = call;
  while (ts.isPropertyAccessExpression(made.parent) || ts.isCallExpression(made.parent)) {
    made = made.parent; // Ends at the statement: calls chained on the timeline.
  }
  const declaration = made.parent;
  const statement = declaration.parent.parent;
  if (!ts.isVariableDeclaration(declaration) || !ts.isIdentifier(declaration.name) || !ts.isVariableStatement(statement)) {
    return undefined;
  }
  const holder = statement.parent;
  if (!ts.isBlock(holder) && !ts.isSourceFile(holder)) {
    return undefined;
  }
  const name = declaration.name.text;
  const steps = holder.statements.filter((candidate) => buildsOn(candidate, name));
  const text = holder.getSourceFile().text;
  const start = statement.getStart();
  const lineStart = text.lastIndexOf('\n', start) + 1;
  return { name, start, end: (steps.at(-1) ?? statement).end, indent: /^[ \t]*/.exec(text.slice(lineStart, start))?.[0] ?? '', holder, steps };
}

// `timeline.add(…).label(…);`: judged by the first call on the name.
function buildsOn(statement: ts.Statement, name: string): boolean {
  if (!ts.isExpressionStatement(statement)) {
    return false;
  }
  let expression = statement.expression;
  let method = '';
  while (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression)) {
    method = expression.expression.name.text;
    expression = expression.expression.expression;
  }
  return ts.isIdentifier(expression) && expression.text === name && BUILDING.has(method);
}
