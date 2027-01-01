// The scripts that draw a shader effect (resources/shaders), put in the site's own src/scripts/shaders when an animation
// uses one. They are the site's from then on: plain files the person can read and change, with no package to install.
//
// An animation only gives the element numbers to go by, custom properties such as `--liquid`, so its call is as any other
// and the Anime.js editor can change it. The script that has the call imports the one that draws: that import is all this
// adds and takes out, for every way a script is changed, undo and redo included.
import * as fs from 'node:fs';
import * as path from 'node:path';
import ts from 'typescript';
import { propertyName } from './animationCalls';
import { eolOf, parsed, visit } from './scriptSyntax';

const FOLDER = 'src/scripts/shaders';
const RESOURCES = path.join(__dirname, '../../../resources/shaders');

/** The custom property that asks for each shader, by the name of its file. */
const SHADER_PROPERTIES = { liquid: '--liquid', ring: '--ring', warp: '--warp', develop: '--develop', globe: '--globe', torn: '--torn' } as const;
type Shader = keyof typeof SHADER_PROPERTIES;
const SHADERS: readonly Shader[] = ['liquid', 'ring', 'warp', 'develop', 'globe', 'torn'];

export interface ShadedScript {
  readonly source: string;
  /** What the site needs for it, by its path in the project. Read from Stacki's own files. */
  readonly files: readonly string[];
}

/** The script with an import for each shader its animations use, and without one for a shader they do not. */
export function withShaders(script: { readonly name: string; readonly source: string }): ShadedScript {
  const file = parsed(script.source, script.name);
  if (file === undefined) {
    return { source: script.source, files: [] };
  }
  const used = shadersIn(file);
  const imports = file.statements.filter(ts.isImportDeclaration);
  const { source } = script;
  const eol = eolOf(source);
  let next = source;
  // From the end of the file up, so that no edit moves what another one is about.
  for (const statement of [...imports].reverse()) {
    const shader = SHADERS.find((name) => shaderImported(statement, script.name) === name);
    if (shader !== undefined && !used.has(shader)) {
      const start = statement.getStart(file);
      const end = statement.end + (/^[ \t]*\r?\n/.exec(source.slice(statement.end))?.[0].length ?? 0);
      next = next.slice(0, start) + next.slice(end);
    }
  }
  const missing = [...used].filter((name) => !imports.some((statement) => shaderImported(statement, script.name) === name));
  if (missing.length > 0) {
    const kept = parsed(next, script.name)?.statements.filter(ts.isImportDeclaration).at(-1);
    const lines = missing.map((name) => `import '${specifierFrom(script.name, name)}';`);
    const place = kept?.end ?? 0;
    next = kept === undefined ? `${lines.join(eol)}${eol}${next}` : `${next.slice(0, place)}${eol}${lines.join(eol)}${next.slice(place)}`;
  }
  return { source: next, files: used.size === 0 ? [] : ['images', ...used].map((name) => `${FOLDER}/${name}.js`) };
}

/** What Stacki puts in a site at `file`, one of `ShadedScript.files`. */
export function shaderFile(file: string): Buffer {
  return fs.readFileSync(path.join(RESOURCES, path.posix.basename(file)));
}

function shadersIn(file: ts.SourceFile): ReadonlySet<Shader> {
  const used = new Set<Shader>();
  visit(file, (node) => {
    if (ts.isPropertyAssignment(node)) {
      const name = propertyName(node.name);
      const shader = SHADERS.find((candidate) => SHADER_PROPERTIES[candidate] === name);
      if (shader !== undefined) {
        used.add(shader);
      }
    }
  });
  return used;
}

// Only an import of nothing but the file is Stacki's: one that takes names from it is the person's own.
function shaderImported(statement: ts.ImportDeclaration, script: string): Shader | undefined {
  if (statement.importClause !== undefined || !ts.isStringLiteral(statement.moduleSpecifier)) {
    return undefined;
  }
  const target = path.posix.join(path.posix.dirname(script), statement.moduleSpecifier.text);
  return SHADERS.find((name) => target === `${FOLDER}/${name}.js`);
}

function specifierFrom(script: string, shader: Shader): string {
  const relative = path.posix.relative(path.posix.dirname(script), `${FOLDER}/${shader}.js`);
  return relative.startsWith('.') ? relative : `./${relative}`;
}
