// Indonesian `animations` strings. Held to English's keys by the compiler and to its placeholders by the parity test.
import type { CatalogOf } from '../../../../core/i18n/catalog';
import type { MessageKey } from '../en/animations';

export const messages = {
  'animations.add': 'Tambah animasi',
  'animations.added': '“{name}” ditambahkan. Tekan “{interact}” di kanvas untuk menyempurnakannya.',
  'animations.effect.fade': 'Pudar',
  'animations.effect.fadeIn': 'Muncul perlahan',
  'animations.effect.grow': 'Membesar',
  'animations.effect.lift': 'Terangkat',
  'animations.effect.slideDown': 'Geser ke bawah',
  'animations.effect.slideLeft': 'Geser ke kiri',
  'animations.effect.slideRight': 'Geser ke kanan',
  'animations.effect.slideUp': 'Geser ke atas',
  'animations.effect.tilt': 'Miring',
  'animations.effect.zoomIn': 'Perbesar masuk',
  'animations.openComponent': 'Buka komponen ini untuk menganimasikan elemen di dalamnya.',
  'animations.problem.changed': 'Skrip animasi berubah pada saat yang sama. Coba lagi.',
  'animations.problem.filesystem': 'Stacki tidak dapat membaca atau menyimpan skrip animasi.',
  'animations.problem.missing': 'Animasi itu sudah tidak ada di skrip.',
  'animations.problem.noPackage': 'Situs ini tidak memiliki Anime.js. Pasang paket animejs terlebih dahulu.',
  'animations.problem.scriptCode': 'Skrip animasi berisi kode yang tidak dapat diubah Stacki. Edit di panel File.',
  'animations.remove': 'Hapus animasi',
  'animations.title': 'Animasi',
  'animations.trigger.click': 'Saat diklik',
  'animations.trigger.hover': 'Saat kursor di atasnya',
  'animations.trigger.load': 'Saat halaman dimuat',
  'animations.trigger.view': 'Saat digulir ke tampilan',
  'animations.tune': 'Tekan “{interact}” di kanvas untuk menyempurnakannya di editor Anime.js.',
  'animations.what': 'Efek',
  'animations.when': 'Diputar',
} as const satisfies CatalogOf<MessageKey>;
