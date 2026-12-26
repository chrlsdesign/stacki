// Key names in the app's own words. The messages write modifiers as a Mac does ("⌥-click", "⇧ by 10"), which means
// nothing on a Windows or Linux keyboard: there the glyphs become the words printed on the keys, Alt, Shift and Ctrl.
// Done once, where a catalog is loaded, so all the languages and every tooltip follow without a second set of messages.
import type { Catalog, MessageValue } from '../../../shared/core/i18n/catalog';

const GLYPH_WORDS: Readonly<Record<string, string>> = { '⌥': 'Alt', '⇧': 'Shift', '⌘': 'Ctrl', '⌃': 'Ctrl' };
const GLYPHS = /([⌥⇧⌘⌃])( Enter|(?=[A-Z0-9←→↑↓⌥⇧⌘⌃]))?/g;
// The Mac's key by name rather than by glyph. Named here because "option" is an ordinary word elsewhere.
const OPTION_KEY_MESSAGES: ReadonlySet<string> = new Set(['style.spacingEditor.optionClick', 'styleModel.shared.optionClick', 'styleModel.clipPath.tagEdit']);

/** `⌥←` as `Alt+←`, `⌥-click` as `Alt-click`, `⌘ Enter` as `Ctrl+Enter`; unchanged on a Mac. */
export function platformKeyText(text: string, platform: NodeJS.Platform): string {
  // A sentence that already names both keyboards ("⌘ or Ctrl Enter") reads right on each.
  if (platform === 'darwin' || text.includes('Ctrl')) {
    return text;
  }
  return text.replace(GLYPHS, (_match, glyph: string, next: string | undefined) => {
    const word = GLYPH_WORDS[glyph] ?? glyph;
    return next === undefined ? word : `${word}+${next.trim()}`;
  });
}

/** A catalog with its key names as the platform writes them. */
export function platformCatalog<Messages extends Catalog>(catalog: Messages, platform: NodeJS.Platform): Catalog {
  if (platform === 'darwin') {
    return catalog;
  }
  return Object.fromEntries(Object.entries(catalog).map(([key, message]) => [key, platformMessage(key, message, platform)]));
}

function platformMessage(key: string, message: MessageValue, platform: NodeJS.Platform): MessageValue {
  if (typeof message !== 'string') {
    return message;
  }
  const text = platformKeyText(message, platform);
  return OPTION_KEY_MESSAGES.has(key) ? text.replace('Option', 'Alt') : text;
}
