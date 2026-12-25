// The files a class can be written in: a site's own source, which the class suggestions
// read too (project:classes), its stylesheet folders, and Markdown, whose HTML has classes.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { classSourceKind, type ClassSourceKind } from '../../shared/page/classNames';
import { runSliced, type SlicedWork } from '../lib/slicedWork';
import { walkFolderSliced } from './projectWalk';

const SOURCE_FOLDERS = ['src', 'public', 'styles'];

export interface ClassSourceFile {
  readonly path: string;
  readonly kind: ClassSourceKind;
}

/** Every such file once, in path order. */
export function classSourceFiles(root: string, styleFolders: readonly string[]): Promise<readonly ClassSourceFile[]> {
  return runSliced(classSourceFilesSliced(root, styleFolders));
}

function* classSourceFilesSliced(root: string, styleFolders: readonly string[]): SlicedWork<readonly ClassSourceFile[]> {
  const files = new Map<string, ClassSourceKind>();
  for (const folder of new Set([...SOURCE_FOLDERS, ...styleFolders])) {
    const directory = path.join(root, folder);
    if (!fs.existsSync(directory)) {
      continue;
    }
    yield* walkFolderSliced(directory, (entry) => {
      if (entry.kind === 'directory') {
        return entry.name === 'node_modules' ? 'skip' : 'descend';
      }
      const kind = /\.(?:md|mdoc)$/i.test(entry.name) ? 'markup' : classSourceKind(entry.name);
      if (kind !== undefined) {
        files.set(entry.path, kind);
      }
      return undefined;
    });
  }
  return [...files].map(([file, kind]) => ({ path: file, kind })).sort((left, right) => (left.path < right.path ? -1 : 1));
}
