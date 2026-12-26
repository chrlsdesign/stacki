// Tells the main process the person's own keyboard shortcuts, so the application menu's accelerators are the keys they
// chose (electron/app/applicationMenu.ts). Fire and forget, as the language is (localeBridge.ts): the renderer's stored
// keys are the source of truth and are sent again at every start and change.
import { parseIpcPayload } from '../../shared/ipc/ipcPayloads';
import type { CustomShortcuts } from '../../shared/properties/editorShortcuts';

export function mirrorCustomShortcuts(custom: CustomShortcuts): void {
  window.avb.setShortcuts(parseIpcPayload('shortcuts:set', { custom })).catch((failure: unknown) => {
    console.warn(`[shortcuts] could not tell the main process the keys: ${String(failure)}`);
  });
}
