// The Animation tab's IPC (src/features/animations): lists, adds, renames and removes animations in the open project's
// animation scripts (electron/project/animations/animationScript.ts). Expected failures come back as a named problem.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';
import { err, ok } from '../../shared/core/result';
import { toRecord } from '../../shared/core/record';
import { isSiteScript, type AnimationResult } from '../../shared/properties/animations/animationsContract';
import { digestOf } from '../documents/atomicWrite';
import type { DocumentActors } from '../documents/documentActors';
import { animationsIn, withAnimation, withCode, withoutAnimation } from '../project/animations/animationScript';
import { shaderFile, withShaders } from '../project/animations/shaderFiles';
import { withUpdate } from '../project/animations/animationUpdate';
import { elementAnimations, withAnimationId, withFirstId } from '../project/animations/siteAnimations';
import { timelinesIn, withoutStep, withStep, withSwap } from '../project/animations/timelineScript';
import { idUses, mergeAnimation, withParameters, type ScriptText } from '../project/animations/animationMerge';
import { createProjectFile, readProjectText, writeExclusive } from '../project/fonts/fontFiles';
import { projectPath as resolveInProject } from '../project/seo/seoFiles';
import type { MainHost } from './mainHost';

type Host = Pick<MainHost, 'ipcMain' | 'assertInProject' | 'noteAppWrite'> & { readonly documents: Pick<DocumentActors, 'writeText'> };

const SCRIPTS_FOLDER = ['src', 'scripts'] as const;

export function registerAnimationHandlers(host: Host): void {
  const root = (projectPath: string): string => {
    const canonical = fs.realpathSync(projectPath);
    host.assertInProject(path.join(canonical, 'package.json'));
    assert(path.isAbsolute(canonical), 'A project root is absolute');
    return canonical;
  };
  host.ipcMain.handle('animations:list', (_event, { projectPath, script }) => {
    const source = readScript(root(projectPath), script);
    if (!source.ok) {
      return source;
    }
    return source.value === undefined ? ok([]) : animationsIn(source.value);
  });
  host.ipcMain.handle('animations:element', (_event, { projectPath, element }) => ok(elementAnimations(siteScripts(root(projectPath)), element)));
  host.ipcMain.handle('animations:add', (_event, { projectPath, script, draft }) => {
    const project = root(projectPath);
    if (!hasAnime(project)) {
      return err('no-package');
    }
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    const next = withAnimation(source.value, draft, animationIds(project));
    if (!next.ok) {
      return next;
    }
    const written = writeScript(host, project, { script, before: source.value, after: next.value.source });
    return written.ok ? ok({ id: next.value.id }) : written;
  });
  host.ipcMain.handle('animations:remove', (_event, { projectPath, script, id }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const next = withoutAnimation(source.value, id);
    if (!next.ok) {
      return next;
    }
    const written = writeScript(host, project, { script, before: source.value, after: next.value.source });
    return written.ok ? ok({ code: next.value.code }) : written;
  });
  host.ipcMain.handle('animations:merge', (_event, { projectPath, addition }) => {
    const project = root(projectPath);
    const script = scriptWithId(project, addition.id);
    if (!script.ok) {
      return script;
    }
    if (script.value === undefined) {
      return ok({ kind: 'unused' });
    }
    const { name, source } = script.value;
    const merged = mergeAnimation(script.value, addition);
    if (!merged.ok) {
      return merged;
    }
    const written = writeScript(host, project, { script: name, before: source, after: merged.value.source });
    return written.ok ? ok({ kind: 'merged', script: name, before: merged.value.before, after: merged.value.after }) : written;
  });
  host.ipcMain.handle('animations:rewrite', (_event, { projectPath, script, id, from, to }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const next = withParameters({ name: script, source: source.value }, { id, from, to });
    return next.ok ? writeScript(host, project, { script, before: source.value, after: next.value }) : next;
  });
  host.ipcMain.handle('animations:timelines', (_event, { projectPath, scripts }) => {
    const project = root(projectPath);
    return ok(
      [...new Set(scripts)].flatMap((name) => {
        const source = readScript(project, name);
        return source.ok && source.value !== undefined ? timelinesIn({ name, source: source.value }) : [];
      }),
    );
  });
  host.ipcMain.handle('animations:step', (_event, { projectPath, script, step }) => {
    const project = root(projectPath);
    if (!hasAnime(project)) {
      return err('no-package');
    }
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    const next = withStep({ name: script, source: source.value }, step, animationIds(project));
    if (!next.ok) {
      return next;
    }
    const { id, before, after } = next.value;
    const written = writeScript(host, project, { script, before: source.value, after: next.value.source });
    return written.ok ? ok({ id, before, after }) : written;
  });
  host.ipcMain.handle('animations:unstep', (_event, { projectPath, script, id }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const next = withoutStep({ name: script, source: source.value }, id);
    if (!next.ok) {
      return next;
    }
    const { before, after } = next.value;
    const written = writeScript(host, project, { script, before: source.value, after: next.value.source });
    return written.ok ? ok({ before, after }) : written;
  });
  host.ipcMain.handle('animations:swap', (_event, { projectPath, script, from, to }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const next = withSwap({ name: script, source: source.value }, { from, to });
    return next.ok ? writeScript(host, project, { script, before: source.value, after: next.value }) : next;
  });
  host.ipcMain.handle('animations:name', (_event, { projectPath, script, naming }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const named = withFirstId({ name: script, source: source.value }, naming, animationIds(project));
    if (!named.ok) {
      return named;
    }
    const { before, after } = named.value;
    const written = writeScript(host, project, { script, before: source.value, after: named.value.source });
    return written.ok ? ok({ before, after }) : written;
  });
  host.ipcMain.handle('animations:update', (_event, { projectPath, script, change }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const next = withUpdate({ name: script, source: source.value }, change);
    if (!next.ok) {
      return next;
    }
    const { before, after } = next.value;
    const written = writeScript(host, project, { script, before: source.value, after: next.value.source });
    return written.ok ? ok({ before, after }) : written;
  });
  host.ipcMain.handle('animations:rename', (_event, { projectPath, script, id, next }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const renamed = withAnimationId({ name: script, source: source.value }, { id, next }, animationIds(project));
    return renamed.ok ? writeScript(host, project, { script, before: source.value, after: renamed.value }) : renamed;
  });
  host.ipcMain.handle('animations:restore', (_event, { projectPath, script, code }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const next = withCode(source.value, code);
    return next.ok ? writeScript(host, project, { script, before: source.value, after: next.value }) : next;
  });
}

function readScript(root: string, script: string): AnimationResult<string | undefined> {
  if (resolveInProject(root, script) === undefined) {
    return err('filesystem');
  }
  try {
    return ok(readProjectText(root, script));
  } catch {
    return err('filesystem'); // Not text, or not readable.
  }
}

// Whatever changed in the script, it gets the files its shader effects are drawn by, and no others.
function writeScript(
  host: Host,
  root: string,
  change: { readonly script: string; readonly before: string | undefined; readonly after: string },
): AnimationResult<undefined> {
  const absolute = resolveInProject(root, change.script);
  if (absolute === undefined) {
    return err('filesystem');
  }
  const { source: after, files } = withShaders({ name: change.script, source: change.after });
  for (const file of files) {
    // One that is there is the site's own by now, changed perhaps.
    const made = createProjectFile(root, file, shaderFile(file), writeExclusive);
    if (!made.ok && made.error !== 'exists') {
      return err('filesystem');
    }
  }
  if (change.before === undefined) {
    const created = createProjectFile(root, change.script, Buffer.from(after, 'utf8'), writeExclusive);
    if (!created.ok) {
      return err('filesystem');
    }
  } else {
    const report = host.documents.writeText(absolute, after, digestOf(change.before));
    if (report.tag !== 'applied') {
      return err(report.tag === 'rejected' && report.reason === 'write-failed' ? 'filesystem' : 'changed');
    }
  }
  host.noteAppWrite(absolute);
  return ok(undefined);
}

function hasAnime(root: string): boolean {
  try {
    const manifest = toRecord(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')));
    return ['dependencies', 'devDependencies'].some((field) => toRecord(manifest?.[field])?.['animejs'] !== undefined);
  } catch {
    return false;
  }
}

// The site's own scripts, by their path in the project.
function siteScripts(root: string): readonly ScriptText[] {
  const folder = path.join(root, ...SCRIPTS_FOLDER);
  if (!fs.existsSync(folder)) {
    return [];
  }
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((absolute) => ({ absolute, name: path.relative(root, absolute).split(path.sep).join('/') }))
    .filter(({ name }) => isSiteScript(name))
    .map(({ absolute, name }) => ({ name, source: fs.readFileSync(absolute, 'utf8') }));
}

// Every `id` written in a script, whatever it names: the editor refuses to save an animation it finds twice.
function writtenIds(source: string): readonly string[] {
  return [...source.matchAll(/\bid:\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map((match) => (match[2] ?? '').replace(/\\(.)/g, '$1'));
}

function animationIds(root: string): ReadonlySet<string> {
  return new Set(siteScripts(root).flatMap(({ source }) => writtenIds(source)));
}

// The one script that has the id. A script is parsed only when the id's own words are in it.
function scriptWithId(root: string, id: string): AnimationResult<ScriptText | undefined> {
  const holding: ScriptText[] = [];
  for (const script of siteScripts(root)) {
    const uses = writtenIds(script.source).includes(id) ? idUses(script, id) : 0;
    if (uses === 'unreadable' || uses > 1) {
      return err('id-code');
    }
    if (uses === 1) {
      holding.push(script);
    }
  }
  return holding.length > 1 ? err('id-code') : ok(holding[0]);
}
