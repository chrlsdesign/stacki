// Color shades: one picked color becomes a light-to-dark scale of a chosen number of steps, each a variable of its own.
//
// The scale is worked out in OKLCH, because equal steps of its lightness look equal: the same steps in HSL make yellows
// jump to white and blues go black early. The picked color is never changed. It takes the place its own lightness gives
// it, and the other shades are spread evenly between it and the two ends, so a brand color is always one of its shades.
import { assert } from '../../../shared/core/assert';
import { formatHex, parsePaintedColor, type RGBA } from '../../lib/colorSpace';

/** Two shades are the fewest that make a scale. */
export const SHADE_STEPS_MIN = 2;
/** The screen's own limit: a color channel has 256 levels, so a longer scale could only repeat shades. */
export const SHADE_STEPS_MAX = 256;
export const SHADE_STEPS_DEFAULT = 9;

/** How the shades are numbered: `1, 2, 3` or `100, 200, 300`. */
export const SHADE_NUMBERINGS = ['hundreds', 'ones'] as const;
export type ShadeNumbering = (typeof SHADE_NUMBERINGS)[number];

export interface ColorShade {
  /** What follows the group's name: `100` in `Color/brand-100`. */
  readonly number: string;
  readonly value: string;
  /** The color that was picked, exactly as it was picked. */
  readonly picked: boolean;
}

// The ends of a scale: nearly white and nearly black, each still carrying a trace of the color.
const LIGHTNESS_LIGHTEST = 0.97;
const LIGHTNESS_DARKEST = 0.25;
// How much of the picked color's strength is gone at each end. Full strength there reads as neon tints and muddy darks.
const CHROMA_LOSS_LIGHTEST = 0.9;
const CHROMA_LOSS_DARKEST = 0.55;
// Halvings of the strength until a color fits the screen: 20 settle it far below one channel level.
const GAMUT_HALVINGS = 20;

interface Oklch {
  readonly lightness: number;
  readonly chroma: number;
  readonly hue: number;
}
type LinearRGB = readonly [red: number, green: number, blue: number];

/** The step count a typed text means, or undefined while it is not one. */
export function parseShadeSteps(text: string): number | undefined {
  if (!/^\d+$/.test(text.trim())) {
    return undefined;
  }
  const steps = Number(text);
  return steps >= SHADE_STEPS_MIN && steps <= SHADE_STEPS_MAX ? steps : undefined;
}

/** The shades of `color`, lightest first; undefined when `color` is not a color this screen can read. */
export function colorShades(color: string, options: { readonly steps: number; readonly numbering: ShadeNumbering }): readonly ColorShade[] | undefined {
  const { steps, numbering } = options;
  assert(Number.isSafeInteger(steps), 'colorShades: the step count is whole');
  assert(steps >= SHADE_STEPS_MIN, 'colorShades: a scale has two shades or more');
  assert(steps <= SHADE_STEPS_MAX, 'colorShades: a scale has no more shades than the screen has levels');
  const parsed = parsePaintedColor(color);
  if (parsed === undefined) {
    return undefined;
  }
  const base = toOklch(parsed);
  const pickedIndex = nearestStep(base.lightness, steps);
  return Array.from({ length: steps }, (_, index) => ({
    number: String((index + 1) * (numbering === 'hundreds' ? 100 : 1)),
    value: index === pickedIndex ? color.trim() : shadeAt(base, parsed.a, { index, pickedIndex, steps }),
    picked: index === pickedIndex,
  }));
}

// The step whose even share of the scale is closest to the color's own lightness.
function nearestStep(lightness: number, steps: number): number {
  const along = (LIGHTNESS_LIGHTEST - lightness) / (LIGHTNESS_LIGHTEST - LIGHTNESS_DARKEST);
  return Math.round(Math.min(1, Math.max(0, along)) * (steps - 1));
}

function shadeAt(base: Oklch, alpha: number, place: { readonly index: number; readonly pickedIndex: number; readonly steps: number }): string {
  const { index, pickedIndex, steps } = place;
  assert(index !== pickedIndex, 'shadeAt: the picked color is kept as it is, not worked out');
  // A color already past an end (white, black) is that end, so the scale still only ever gets darker.
  const [end, distance, loss] =
    index < pickedIndex
      ? [Math.max(LIGHTNESS_LIGHTEST, base.lightness), (pickedIndex - index) / pickedIndex, CHROMA_LOSS_LIGHTEST]
      : [Math.min(LIGHTNESS_DARKEST, base.lightness), (index - pickedIndex) / (steps - 1 - pickedIndex), CHROMA_LOSS_DARKEST];
  const shade = { lightness: base.lightness + (end - base.lightness) * distance, chroma: base.chroma * (1 - loss * distance), hue: base.hue };
  return formatHex({ ...toScreen(shade), a: alpha });
}

// The color at its strongest that the screen can still show: weakening it keeps its lightness and hue, where cutting
// the channels off would shift both.
function toScreen(color: Oklch): Pick<RGBA, 'r' | 'g' | 'b'> {
  let fits = 0;
  let tooStrong = color.chroma;
  if (isOnScreen(toLinear(color))) {
    fits = color.chroma;
  } else {
    for (let halving = 0; halving < GAMUT_HALVINGS; halving += 1) {
      const chroma = (fits + tooStrong) / 2;
      if (isOnScreen(toLinear({ ...color, chroma }))) {
        fits = chroma;
      } else {
        tooStrong = chroma;
      }
    }
  }
  const [red, green, blue] = toLinear({ ...color, chroma: fits });
  return { r: toChannel(red), g: toChannel(green), b: toChannel(blue) };
}

function isOnScreen(color: LinearRGB): boolean {
  return color.every((channel) => channel >= -0.0001 && channel <= 1.0001);
}

function toChannel(linear: number): number {
  const bounded = Math.min(1, Math.max(0, linear));
  return Math.round((bounded <= 0.0031308 ? bounded * 12.92 : 1.055 * bounded ** (1 / 2.4) - 0.055) * 255);
}
function fromChannel(channel: number): number {
  const share = channel / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

// The two conversions are Björn Ottosson's published OKLab matrices (https://bottosson.github.io/posts/oklab/).
function toOklch(color: RGBA): Oklch {
  const red = fromChannel(color.r);
  const green = fromChannel(color.g);
  const blue = fromChannel(color.b);
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const greenRed = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const blueYellow = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  return {
    lightness: 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    chroma: Math.hypot(greenRed, blueYellow),
    hue: Math.atan2(blueYellow, greenRed),
  };
}
function toLinear({ lightness, chroma, hue }: Oklch): LinearRGB {
  const greenRed = chroma * Math.cos(hue);
  const blueYellow = chroma * Math.sin(hue);
  const long = (lightness + 0.3963377774 * greenRed + 0.2158037573 * blueYellow) ** 3;
  const medium = (lightness - 0.1055613458 * greenRed - 0.0638541728 * blueYellow) ** 3;
  const short = (lightness - 0.0894841775 * greenRed - 1.291485548 * blueYellow) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}
