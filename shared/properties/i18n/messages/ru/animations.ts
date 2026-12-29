// Russian `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Добавить анимацию',
  'animations.added': 'Анимация «{name}» добавлена. Нажмите «{interact}» на холсте, чтобы настроить её.',
  'animations.effect.fade': 'Затухание',
  'animations.effect.fadeIn': 'Появление',
  'animations.effect.grow': 'Увеличение',
  'animations.effect.lift': 'Подъём',
  'animations.effect.slideDown': 'Сдвиг вниз',
  'animations.effect.slideLeft': 'Сдвиг влево',
  'animations.effect.slideRight': 'Сдвиг вправо',
  'animations.effect.slideUp': 'Сдвиг вверх',
  'animations.effect.tilt': 'Наклон',
  'animations.effect.zoomIn': 'Приближение',
  'animations.openComponent': 'Откройте этот компонент, чтобы анимировать элементы внутри него.',
  'animations.problem.changed': 'Скрипт анимации изменился в то же время. Попробуйте ещё раз.',
  'animations.problem.filesystem': 'Stacki не удалось прочитать или сохранить скрипт анимации.',
  'animations.problem.missing': 'Этой анимации больше нет в скрипте.',
  'animations.problem.noPackage': 'На этом сайте нет Anime.js. Сначала установите пакет animejs.',
  'animations.problem.scriptCode': 'В скрипте анимации есть код, который Stacki не может изменить. Отредактируйте его на панели «Файлы».',
  'animations.remove': 'Удалить анимацию',
  'animations.title': 'Анимации',
  'animations.trigger.click': 'По щелчку',
  'animations.trigger.hover': 'При наведении',
  'animations.trigger.load': 'При загрузке страницы',
  'animations.trigger.view': 'При прокрутке до элемента',
  'animations.tune': 'Нажмите «{interact}» на холсте, чтобы настроить её в редакторе Anime.js.',
  'animations.what': 'Эффект',
  'animations.when': 'Запуск',
} as const satisfies CatalogOf<MessageKey>;
