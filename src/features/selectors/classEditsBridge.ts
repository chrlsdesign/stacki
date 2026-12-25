// The class menu's way to the main process: rename a class across the project, or copy
// a class's styles to a new name. Every answer is parsed before the app sees it.
import { ENGLISH_TRANSLATE } from '../../../shared/properties/i18n/englishTranslator';
import type { Translator } from '../../../shared/properties/i18n/messageRef';
import { parseIpcPayload } from '../../../shared/ipc/ipcPayloads';
import type { Result } from '../../../shared/core/result';
import { parseClassEditResult, type ClassEditResult } from '../../../shared/properties/classEdits';
import { propertyErrorTextFor } from '../../lib/i18n/propertyErrorText';

export async function renameProjectClass(
  request: { readonly projectPath: string; readonly from: string; readonly to: string },
  translate: Translator = ENGLISH_TRANSLATE,
): Promise<Result<ClassEditResult, string>> {
  const answer: unknown = await window.avb.renameClass(parseIpcPayload('style:renameClass', request));
  return worded(answer, translate);
}

export async function duplicateProjectClass(
  request: { readonly projectPath: string; readonly classes: readonly string[]; readonly to: string; readonly filePath: string | undefined },
  translate: Translator = ENGLISH_TRANSLATE,
): Promise<Result<ClassEditResult, string>> {
  const answer: unknown = await window.avb.duplicateClass(parseIpcPayload('style:duplicateClass', request));
  return worded(answer, translate);
}

function worded(answer: unknown, translate: Translator): Result<ClassEditResult, string> {
  const result = parseClassEditResult(answer);
  return result.ok ? result : { ok: false, error: propertyErrorTextFor(result.error, translate) };
}
