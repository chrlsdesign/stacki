// The Animation tab's IPC (src/features/animations): lists, adds, renames and removes animations in the open project's
// animation scripts (electron/project/animations/animationScript.ts). Expected failures come back as a named problem.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { assert } from '../../shared/core/assert';
import { err, ok } from '../../shared/core/result';
import { toRecord } from '../../shared/core/record';
import type { AnimationResult } from '../../shared/properties/animations/animationsContract';
import { digestOf } from '../documents/atomicWrite';
import type { DocumentActors } from '../documents/documentActors';
import { animationsIn, withAnimation, withAnimationId, withCode, withoutAnimation } from '../project/animations/animationScript';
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
  host.ipcMain.handle('animations:rename', (_event, { projectPath, script, id, next }) => {
    const project = root(projectPath);
    const source = readScript(project, script);
    if (!source.ok) {
      return source;
    }
    if (source.value === undefined) {
      return err('missing');
    }
    const renamed = withAnimationId(source.value, { id, next }, animationIds(project));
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

function writeScript(
  host: Host,
  root: string,
  change: { readonly script: string; readonly before: string | undefined; readonly after: string },
): AnimationResult<undefined> {
  const absolute = resolveInProject(root, change.script);
  if (absolute === undefined) {
    return err('filesystem');
  }
  if (change.before === undefined) {
    const created = createProjectFile(root, change.script, Buffer.from(change.after, 'utf8'), writeExclusive);
    if (!created.ok) {
      return err('filesystem');
    }
  } else {
    const report = host.documents.writeText(absolute, change.after, digestOf(change.before));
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

// Every `id` written in the site's scripts, whatever it names: the editor refuses to save an animation it finds twice.
function animationIds(root: string): ReadonlySet<string> {
  const ids = new Set<string>();
  const folder = path.join(root, ...SCRIPTS_FOLDER);
  if (!fs.existsSync(folder)) {
    return ids;
  }
  for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:js|ts|jsx|tsx)$/.test(entry.name)) {
      continue;
    }
    const source = fs.readFileSync(path.join(entry.parentPath, entry.name), 'utf8');
    for (const match of source.matchAll(/\bid:\s*(['"`])((?:\\.|(?!\1).)*)\1/g)) {
      ids.add((match[2] ?? '').replace(/\\(.)/g, '$1'));
    }
  }
  return ids;
}
