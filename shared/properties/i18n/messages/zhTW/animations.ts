// Traditional Chinese `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': '新增動畫',
  'animations.added': '已新增「{name}」。在畫布上點擊「{interact}」即可微調。',
  'animations.effect.fade': '淡化',
  'animations.effect.fadeIn': '淡入',
  'animations.effect.grow': '放大',
  'animations.effect.lift': '上浮',
  'animations.effect.slideDown': '向下滑動',
  'animations.effect.slideLeft': '向左滑動',
  'animations.effect.slideRight': '向右滑動',
  'animations.effect.slideUp': '向上滑動',
  'animations.effect.tilt': '傾斜',
  'animations.effect.zoomIn': '縮放進入',
  'animations.openComponent': '開啟此元件即可為其中的元素加上動畫。',
  'animations.problem.changed': '動畫指令碼同時遭到變更，請再試一次。',
  'animations.problem.filesystem': 'Stacki 無法讀取或儲存動畫指令碼。',
  'animations.problem.missing': '該動畫已不在指令碼中。',
  'animations.problem.noPackage': '此網站沒有 Anime.js，請先安裝 animejs 套件。',
  'animations.problem.scriptCode': '動畫指令碼中有 Stacki 無法變更的程式碼，請在「檔案」面板中編輯。',
  'animations.remove': '移除動畫',
  'animations.title': '動畫',
  'animations.trigger.click': '點擊時',
  'animations.trigger.hover': '游標停留時',
  'animations.trigger.load': '頁面載入時',
  'animations.trigger.view': '捲動到可見時',
  'animations.tune': '在畫布上點擊「{interact}」，即可在 Anime.js 編輯器中微調。',
  'animations.what': '效果',
  'animations.when': '播放時機',
} as const satisfies CatalogOf<MessageKey>;
