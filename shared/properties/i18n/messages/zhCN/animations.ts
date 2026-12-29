// Simplified Chinese `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': '添加动画',
  'animations.added': '已添加“{name}”。在画布上点击“{interact}”即可微调。',
  'animations.effect.fade': '淡化',
  'animations.effect.fadeIn': '淡入',
  'animations.effect.grow': '放大',
  'animations.effect.lift': '上浮',
  'animations.effect.slideDown': '向下滑动',
  'animations.effect.slideLeft': '向左滑动',
  'animations.effect.slideRight': '向右滑动',
  'animations.effect.slideUp': '向上滑动',
  'animations.effect.tilt': '倾斜',
  'animations.effect.zoomIn': '缩放进入',
  'animations.openComponent': '打开此组件即可为其中的元素添加动画。',
  'animations.problem.changed': '动画脚本同时被更改，请重试。',
  'animations.problem.filesystem': 'Stacki 无法读取或保存动画脚本。',
  'animations.problem.missing': '该动画已不在脚本中。',
  'animations.problem.noPackage': '此网站没有 Anime.js，请先安装 animejs 包。',
  'animations.problem.scriptCode': '动画脚本中有 Stacki 无法更改的代码，请在“文件”面板中编辑。',
  'animations.remove': '移除动画',
  'animations.title': '动画',
  'animations.trigger.click': '点击时',
  'animations.trigger.hover': '悬停时',
  'animations.trigger.load': '页面加载时',
  'animations.trigger.view': '滚动到可见时',
  'animations.tune': '在画布上点击“{interact}”，即可在 Anime.js 编辑器中微调。',
  'animations.what': '效果',
  'animations.when': '播放时机',
} as const satisfies CatalogOf<MessageKey>;
