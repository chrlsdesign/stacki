// Hebrew `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'הוספת אנימציה',
  'animations.added': '„{name}” נוספה. יש ללחוץ על „{interact}” בקנבס כדי לכוונן אותה.',
  'animations.effect.fade': 'עמעום',
  'animations.effect.fadeIn': 'הופעה הדרגתית',
  'animations.effect.grow': 'הגדלה',
  'animations.effect.lift': 'הרמה',
  'animations.effect.slideDown': 'החלקה למטה',
  'animations.effect.slideLeft': 'החלקה שמאלה',
  'animations.effect.slideRight': 'החלקה ימינה',
  'animations.effect.slideUp': 'החלקה למעלה',
  'animations.effect.tilt': 'הטיה',
  'animations.effect.zoomIn': 'התקרבות',
  'animations.openComponent': 'יש לפתוח את הרכיב הזה כדי להנפיש את האלמנטים שבתוכו.',
  'animations.problem.changed': 'סקריפט האנימציה השתנה באותו זמן. יש לנסות שוב.',
  'animations.problem.filesystem': 'Stacki לא הצליח לקרוא או לשמור את סקריפט האנימציה.',
  'animations.problem.missing': 'האנימציה הזאת כבר לא נמצאת בסקריפט.',
  'animations.problem.noPackage': 'באתר הזה אין Anime.js. יש להתקין קודם את החבילה animejs.',
  'animations.problem.scriptCode': 'בסקריפט האנימציה יש קוד ש־Stacki לא יכול לשנות. אפשר לערוך אותו בחלונית הקבצים.',
  'animations.remove': 'הסרת אנימציה',
  'animations.title': 'אנימציות',
  'animations.trigger.click': 'בלחיצה',
  'animations.trigger.hover': 'במעבר עם העכבר',
  'animations.trigger.load': 'בטעינת הדף',
  'animations.trigger.view': 'בגלילה אל האלמנט',
  'animations.tune': 'יש ללחוץ על „{interact}” בקנבס כדי לכוונן אותה בעורך של Anime.js.',
  'animations.what': 'אפקט',
  'animations.when': 'הפעלה',
} as const satisfies CatalogOf<MessageKey>;
