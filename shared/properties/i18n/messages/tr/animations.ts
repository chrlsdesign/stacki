// Turkish `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Animasyon ekle',
  'animations.added': '“{name}” eklendi. İnce ayar için tuvalde “{interact}” düğmesine basın.',
  'animations.effect.fade': 'Soldur',
  'animations.effect.fadeIn': 'Belirerek gel',
  'animations.effect.grow': 'Büyüt',
  'animations.effect.lift': 'Yükselt',
  'animations.effect.slideDown': 'Aşağı kay',
  'animations.effect.slideLeft': 'Sola kay',
  'animations.effect.slideRight': 'Sağa kay',
  'animations.effect.slideUp': 'Yukarı kay',
  'animations.effect.tilt': 'Eğ',
  'animations.effect.zoomIn': 'Yakınlaş',
  'animations.openComponent': 'İçindeki öğeleri canlandırmak için bu bileşeni açın.',
  'animations.problem.changed': 'Animasyon betiği aynı anda değişti. Yeniden deneyin.',
  'animations.problem.filesystem': 'Stacki animasyon betiğini okuyamadı veya kaydedemedi.',
  'animations.problem.missing': 'Bu animasyon artık betikte değil.',
  'animations.problem.noPackage': 'Bu sitede Anime.js yok. Önce animejs paketini yükleyin.',
  'animations.problem.scriptCode': 'Animasyon betiğinde Stacki’nin değiştiremediği kod var. Dosyalar panelinde düzenleyin.',
  'animations.remove': 'Animasyonu kaldır',
  'animations.title': 'Animasyonlar',
  'animations.trigger.click': 'Tıklanınca',
  'animations.trigger.hover': 'Üzerine gelince',
  'animations.trigger.load': 'Sayfa yüklenince',
  'animations.trigger.view': 'Kaydırınca görünür olduğunda',
  'animations.tune': 'Anime.js düzenleyicisinde ince ayar yapmak için tuvalde “{interact}” düğmesine basın.',
  'animations.what': 'Efekt',
  'animations.when': 'Oynatma',
} as const satisfies CatalogOf<MessageKey>;
