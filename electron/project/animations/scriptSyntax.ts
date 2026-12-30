// Reading an animation script as JavaScript or TypeScript, without running it: shared by the code that adds and removes
// whole animations (animationScript.ts) and the code that adds to one already there (animationMerge.ts).
import ts from 'typescript';

/** The parsed script, or undefined for one with a syntax error. The name's extension says which language it is. */
export function parsed(source: string, name = 'animations.js'): ts.SourceFile | undefined {
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  const { diagnostics } = ts.transpileModule(source, { fileName: name, reportDiagnostics: true, compilerOptions: { allowJs: true } });
  return (diagnostics ?? []).length === 0 ? file : undefined;
}

// Every node once, without recursion: a script nests as deep as its author wrote it.
export function visit(root: ts.Node, see: (node: ts.Node) => void): void {
  const pending: ts.Node[] = [root];
  for (let node = pending.pop(); node !== undefined; node = pending.pop()) {
    see(node);
    const children: ts.Node[] = [];
    ts.forEachChild(node, (child) => void children.push(child));
    pending.push(...children.reverse());
  }
}

/** The line ending the script already uses. */
export function eolOf(source: string): string {
  return source.includes('\r\n') ? '\r\n' : '\n';
}
