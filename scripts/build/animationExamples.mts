// The guide's examples (src/features/animations/guide), written by the functions that write a site's own animations.
// A copy kept by hand would go out of date with the first effect that is tuned; made while the app is built, it cannot.
//
// A Vite plugin: `virtual:animation-examples` lists the entries, and each loads a module of its own, so an example runs
// its one script, and a shader is loaded only by the example that draws with it.
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { withAnimation } from '../../electron/project/animations/animationScript';
import { NEW_SCRIPT } from '../../electron/project/animations/animationCode';
import { withShaders } from '../../electron/project/animations/shaderFiles';
import { withStep } from '../../electron/project/animations/timelineScript';
import type { AnimationDraft, TimelineStep } from '../../shared/properties/animations/animationsContract';
import { EXAMPLE_STEPS, EXAMPLE_TARGETS, GUIDE_ENTRIES, type GuideEntry } from '../../src/features/animations/guide/guideEntries';
import type { ExampleValue } from '../../src/features/animations/guide/exampleMessage';

const LIST = 'virtual:animation-examples';
const ONE = `${LIST}/`;
// Vite's mark for a module that is not a file.
const RESOLVED = '\0';
const SCRIPT = 'src/scripts/animations/example.js';
const SHADERS = fileURLToPath(new URL('../../resources/shaders/', import.meta.url)).replaceAll('\\', '/');

export function animationExamples(): Plugin {
  return {
    name: 'stacki-animation-examples',
    resolveId(id) {
      return id === LIST || id.startsWith(ONE) ? RESOLVED + id : undefined;
    },
    load(id) {
      if (id === RESOLVED + LIST) {
        const lines = GUIDE_ENTRIES.map((entry) => {
          const code = shownCode(exampleScript(entry));
          return `  '${entry.id}': { start: () => import('${ONE}${entry.id}'), code: ${JSON.stringify(code)}, values: ${JSON.stringify(valuesOf(code))} },\n`;
        });
        return `export const examples = {\n${lines.join('')}};\n`;
      }
      if (id.startsWith(RESOLVED + ONE)) {
        const name = id.slice((RESOLVED + ONE).length);
        const entry = GUIDE_ENTRIES.find((candidate) => candidate.id === name);
        if (entry === undefined) {
          throw new Error(`animationExamples: no guide entry is called ${name}`);
        }
        // The shaders are Stacki's own files here, where a site has copies.
        return exampleScript(entry).replaceAll(/(?<=import ')[./]+\/shaders\//g, SHADERS);
      }
      return undefined;
    },
  };
}

/** The script a site would have with this entry's choices on the example's elements. */
export function exampleScript({ id, choices }: GuideEntry): string {
  const { timeline, ...chosen } = choices;
  const [first, ...others] = EXAMPLE_TARGETS;
  const draft: AnimationDraft = { ...chosen, target: first, container: undefined, id: undefined };
  const added = timeline === 'none' ? withAnimation(undefined, draft, new Set()) : undefined;
  const source = added === undefined ? timelineScript(draft, others) : added.ok ? added.value.source : undefined;
  if (source === undefined) {
    throw new Error(`animationExamples: the choices of ${id} make no animation`);
  }
  return withShaders({ name: SCRIPT, source }).source;
}

/** The animation itself, without what every script starts with. */
export function shownCode(source: string): string {
  const start = NEW_SCRIPT.slice(NEW_SCRIPT.indexOf('\n\n')).trim();
  const at = source.indexOf(start);
  if (at < 0) {
    throw new Error('animationExamples: a script starts as every new one does');
  }
  return source.slice(at + start.length).trim();
}

/** The parameters in `code`, which are written one on a line, each as a person would say it: `40 → 0`. */
export function valuesOf(code: string): readonly ExampleValue[] {
  const values = new Map<string, string>();
  for (const [, name, written] of code.matchAll(/^\s+'?(-{0,2}\w[\w-]*)'?: (.+),$/gm)) {
    if (name !== undefined && written !== undefined && !values.has(name)) {
      values.set(name, spoken(written));
    }
  }
  return [...values].map(([name, value]) => ({ name, value }));
}

function spoken(written: string): string {
  const bare = (value: string): string => value.trim().replace(/^'(.*)'$/, '$1');
  const moves = /^\{ from: (.+), to: ([^{}]+) \}$/.exec(written);
  if (moves !== null) {
    const [from, to] = [bare(moves[1] ?? ''), bare(moves[2] ?? '')];
    return from === to ? to : `${from} → ${to}`;
  }
  const held = /^\{ to: ([^,{}]+), ease: [^{}]+ \}$/.exec(written);
  return bare(held?.[1] ?? written);
}

// Each element's step after the one before it, as a person adds them.
function timelineScript(draft: AnimationDraft, others: readonly string[]): string | undefined {
  const name = 'Example timeline';
  const first: TimelineStep = { ...draft, timeline: { kind: 'new', id: name } };
  const later = others.map((target, index): TimelineStep => ({
    ...draft,
    target,
    timeline: { kind: 'existing', id: name, script: SCRIPT, start: EXAMPLE_STEPS[index] ?? 'after' },
  }));
  let source: string | undefined;
  for (const step of [first, ...later]) {
    const added = withStep({ name: SCRIPT, source }, step, new Set());
    if (!added.ok) {
      return undefined;
    }
    source = added.value.source;
  }
  return source;
}
