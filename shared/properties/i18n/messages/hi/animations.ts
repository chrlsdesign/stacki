// Hindi `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'ऐनिमेशन जोड़ें',
  'animations.added': '“{name}” जोड़ा गया। इसे बारीकी से बदलने के लिए कैनवस पर “{interact}” दबाएँ।',
  'animations.effect.fade': 'धुंधला करें',
  'animations.effect.fadeIn': 'धीरे-धीरे दिखें',
  'animations.effect.grow': 'बड़ा करें',
  'animations.effect.lift': 'ऊपर उठाएँ',
  'animations.effect.slideDown': 'नीचे खिसकें',
  'animations.effect.slideLeft': 'बाएँ खिसकें',
  'animations.effect.slideRight': 'दाएँ खिसकें',
  'animations.effect.slideUp': 'ऊपर खिसकें',
  'animations.effect.tilt': 'झुकाएँ',
  'animations.effect.zoomIn': 'ज़ूम इन',
  'animations.openComponent': 'अंदर के एलिमेंट ऐनिमेट करने के लिए यह कंपोनेंट खोलें।',
  'animations.problem.changed': 'ऐनिमेशन स्क्रिप्ट उसी समय बदल गई। फिर से कोशिश करें।',
  'animations.problem.filesystem': 'Stacki ऐनिमेशन स्क्रिप्ट पढ़ या सहेज नहीं सका।',
  'animations.problem.missing': 'वह ऐनिमेशन अब स्क्रिप्ट में नहीं है।',
  'animations.problem.noPackage': 'इस साइट में Anime.js नहीं है। पहले animejs पैकेज इंस्टॉल करें।',
  'animations.problem.scriptCode': 'ऐनिमेशन स्क्रिप्ट में ऐसा कोड है जिसे Stacki नहीं बदल सकता। इसे फ़ाइलें पैनल में संपादित करें।',
  'animations.remove': 'ऐनिमेशन हटाएँ',
  'animations.title': 'ऐनिमेशन',
  'animations.trigger.click': 'क्लिक करने पर',
  'animations.trigger.hover': 'होवर करने पर',
  'animations.trigger.load': 'पेज लोड होने पर',
  'animations.trigger.view': 'स्क्रॉल करके दिखने पर',
  'animations.tune': 'Anime.js एडिटर में बारीकी से बदलने के लिए कैनवस पर “{interact}” दबाएँ।',
  'animations.what': 'इफ़ेक्ट',
  'animations.when': 'कब चले',
} as const satisfies CatalogOf<MessageKey>;
