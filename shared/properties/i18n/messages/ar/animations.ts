// Arabic `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'إضافة حركة',
  'animations.added': 'تمت إضافة «{name}». اضغط «{interact}» على اللوحة لضبطها بدقة.',
  'animations.effect.fade': 'بهتان',
  'animations.effect.fadeIn': 'ظهور تدريجي',
  'animations.effect.grow': 'تكبير',
  'animations.effect.lift': 'رفع',
  'animations.effect.slideDown': 'انزلاق للأسفل',
  'animations.effect.slideLeft': 'انزلاق لليسار',
  'animations.effect.slideRight': 'انزلاق لليمين',
  'animations.effect.slideUp': 'انزلاق للأعلى',
  'animations.effect.tilt': 'إمالة',
  'animations.effect.zoomIn': 'تقريب',
  'animations.openComponent': 'افتح هذا المكوّن لتحريك العناصر الموجودة داخله.',
  'animations.problem.changed': 'تغيّر سكربت الحركة في الوقت نفسه. حاول مرة أخرى.',
  'animations.problem.filesystem': 'تعذّر على Stacki قراءة سكربت الحركة أو حفظه.',
  'animations.problem.missing': 'لم تعد هذه الحركة موجودة في السكربت.',
  'animations.problem.noPackage': 'لا يحتوي هذا الموقع على Anime.js. ثبّت حزمة animejs أولًا.',
  'animations.problem.scriptCode': 'يحتوي سكربت الحركة على كود لا يستطيع Stacki تغييره. عدّله في لوحة الملفات.',
  'animations.remove': 'إزالة الحركة',
  'animations.title': 'الحركات',
  'animations.trigger.click': 'عند النقر',
  'animations.trigger.hover': 'عند مرور المؤشر',
  'animations.trigger.load': 'عند تحميل الصفحة',
  'animations.trigger.view': 'عند الظهور أثناء التمرير',
  'animations.tune': 'اضغط «{interact}» على اللوحة لضبطها بدقة في محرر Anime.js.',
  'animations.what': 'التأثير',
  'animations.when': 'التشغيل',
} as const satisfies CatalogOf<MessageKey>;
