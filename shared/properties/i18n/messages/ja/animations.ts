// Japanese `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'アニメーションを追加',
  'animations.added': '「{name}」を追加しました。キャンバスの「{interact}」を押すと細かく調整できます。',
  'animations.effect.fade': '薄くする',
  'animations.effect.fadeIn': 'フェードイン',
  'animations.effect.grow': '拡大',
  'animations.effect.lift': '浮き上がる',
  'animations.effect.slideDown': '下へスライド',
  'animations.effect.slideLeft': '左へスライド',
  'animations.effect.slideRight': '右へスライド',
  'animations.effect.slideUp': '上へスライド',
  'animations.effect.tilt': '傾ける',
  'animations.effect.zoomIn': 'ズームイン',
  'animations.openComponent': '中の要素をアニメーションさせるには、このコンポーネントを開いてください。',
  'animations.problem.changed': 'アニメーションスクリプトが同時に変更されました。もう一度お試しください。',
  'animations.problem.filesystem': 'Stackiはアニメーションスクリプトを読み込みまたは保存できませんでした。',
  'animations.problem.missing': 'そのアニメーションはもうスクリプトにありません。',
  'animations.problem.noPackage': 'このサイトにはAnime.jsがありません。先にanimejsパッケージをインストールしてください。',
  'animations.problem.scriptCode': 'アニメーションスクリプトにStackiが変更できないコードがあります。ファイルパネルで編集してください。',
  'animations.remove': 'アニメーションを削除',
  'animations.title': 'アニメーション',
  'animations.trigger.click': 'クリック時',
  'animations.trigger.hover': 'ホバー時',
  'animations.trigger.load': 'ページ読み込み時',
  'animations.trigger.view': 'スクロールで表示された時',
  'animations.tune': 'キャンバスの「{interact}」を押すと、Anime.jsエディターで細かく調整できます。',
  'animations.what': '効果',
  'animations.when': '再生のタイミング',
} as const satisfies CatalogOf<MessageKey>;
