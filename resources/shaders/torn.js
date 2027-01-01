// Torn: text or an image that comes in as torn scraps, from its middle outwards, until it is whole. Made by Stacki.
//
// An animation says how much through three properties of the element, which the Anime.js editor can change:
//   '--torn'         how much of it is there: 0 is nothing, 1 is all of it.
//   '--torn-size'    how large the scraps are, as a part of its height: 0.05 is dust, 1 is large pieces.
//   '--torn-spread'  how long its ends wait for the middle: 0 is everywhere at once.
//
// The element itself is what is seen, its text included: a shader only draws the holes in it, once, as a strip of
// pictures, and the animation moves that strip along as the mask of the element.
import { getStage, onProperty, valueOf } from './images.js';

const ACROSS = 6;
const DOWN = 8;
const FRAMES = ACROSS * DOWN;
const PIXELS_MAX = 3e6; // All pictures together. More takes longer to make than a page may wait.
const SIDE_MAX = 4096; // What every device can draw.

// Two frames of most screens. What a slower page would jump over is shown later instead, so every scrap is seen coming.
const FRAME_MS_MAX = 34;

// Before the animation has begun its settings are not there yet, and these are guessed.
const USUAL = [0.3, 1];

const FRAGMENT = `
  uniform vec2 tile, box, margin;
  uniform float scrap, spread;
  float random(vec2 at) {
    vec3 mixed = fract(vec3(at.xyx) * 0.1031);
    mixed += dot(mixed, mixed.yzx + 33.33);
    return fract((mixed.x + mixed.y) * mixed.z);
  }
  float cloud(vec2 at) {
    vec2 cell = floor(at), part = fract(at);
    part = part * part * (3.0 - 2.0 * part);
    return mix(mix(random(cell), random(cell + vec2(1.0, 0.0)), part.x), mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0, 1.0)), part.x), part.y);
  }
  void main() {
    vec2 place = vec2(uv.x, 1.0 - uv.y) * vec2(${ACROSS}, ${DOWN});
    vec2 cell = floor(place), part = fract(place);
    float shown = (cell.y * ${ACROSS}.0 + cell.x) / ${FRAMES - 1}.0;
    vec2 pixel = part * tile - margin;
    vec2 at = pixel / box.y / scrap + 40.0; // Away from 0, where the noise would mirror.
    // Large pieces with a rough edge: the small noise only shows where the large one is about to give way.
    float paper = cloud(at) * 0.55 + cloud(at * 2.7 + 31.0) * 0.27 + cloud(at * 7.3 + 57.0) * 0.18;
    float wait = min(abs(pixel.x / box.x - 0.5) * 2.0, 1.0) * spread + clamp((paper - 0.2) / 0.6, 0.0, 1.0);
    float soft = 0.05;
    color = vec4(smoothstep(0.0, soft, shown * (1.0 + spread + soft) - wait));
  }`;

let draw;

const MASK = ['mask-image', 'mask-size', 'mask-position', 'mask-repeat', 'mask-origin', '-webkit-mask-box-image'];
// A mask ends at the edge of its element, and cuts the tail of a letter that hangs below a tight line. This kind can be
// larger than the element. Firefox does not have it, and cuts those tails until the element is whole.
const REACHES_OUT = CSS.supports('-webkit-mask-box-image', 'none');

class Torn {
  constructor(element) {
    this.element = element;
    this.state = 'whole';
    this.rest();
  }

  // Ready for the animation to play, for the first time or again.
  rest() {
    this.since = undefined;
    this.begun = false;
    this.late = 0;
    this.past = [];
  }

  frame(now) {
    const { element } = this;
    const asked = valueOf(element, '--torn', 1);
    if (getStage() === undefined || this.failed || (asked >= 1 && this.state === 'whole')) {
      this.mend();
      return;
    }
    if (this.state === 'whole') {
      this.state = 'torn';
      this.before = MASK.map((name) => [name, element.style.getPropertyValue(name)]);
      this.place();
    }
    const last = this.past.at(-1);
    if (last?.asked === asked) {
      last.until = now; // One entry for as long as nothing changes, so a wait does not fill it.
    } else {
      this.past.push({ now, until: now, asked });
    }
    if (asked > 0) {
      this.since ??= last?.until ?? now; // It began after the last frame, which can be a while ago as a page starts.
    }
    const wanted = this.wanted(asked);
    if (wanted.look !== this.look && wanted.look === this.asking && !this.busy) {
      void this.tear(wanted);
    }
    this.asking = wanted.look; // Torn once it stays the same: a setting takes a moment to be there.
    if (!this.begun) {
      if (this.strip === undefined || (asked > 0 && this.strip.settings !== wanted.settings.join())) {
        return; // Still hidden.
      }
      this.begun = asked > 0;
      // Making the strip took a while, so all of the animation is seen that much later, and none of it is lost.
      this.late = this.begun ? now - this.since : 0;
    } else {
      this.late += Math.max(now - this.seen - FRAME_MS_MAX, 0); // Nor is what a long frame would jump over.
    }
    this.seen = now;
    const shown = this.shownAt(now - this.late);
    if (shown >= 1) {
      this.mend();
      return;
    }
    if (shown === asked && this.past.length === 1) {
      this.late = 0; // It stands still, as under the playhead of the editor: from here on it is on time.
    }
    this.hold(Math.round(Math.max(shown, 0) * (FRAMES - 1)));
  }

  // How much of it was asked for at `time`. What is older is forgotten. A page that starts has a long frame in which nothing
  // is noted down, so between two entries it is worked out: it would stand still and then jump.
  shownAt(time) {
    const { past } = this;
    while (past.length > 1 && past[1].now <= time) {
      past.shift();
    }
    const [before, after] = past;
    if (after === undefined || time <= before.until) {
      return before.asked;
    }
    return before.asked + ((after.asked - before.asked) * (time - before.until)) / (after.now - before.until);
  }

  // The strip as it should be: its settings, and the size of the element with room around it for what hangs over its edge.
  wanted(asked) {
    const { element, strip } = this;
    const settings =
      asked > 0
        ? [Math.max(valueOf(element, '--torn-size', USUAL[0]), 0.01), Math.max(valueOf(element, '--torn-spread', USUAL[1]), 0)].map((value) =>
            Number(value.toFixed(3)),
          )
        : (strip?.settings.split(',').map(Number) ?? USUAL);
    const [width, height] = [element.offsetWidth, element.offsetHeight];
    return { settings, width, height, look: [...settings, width, height].join() };
  }

  // Hidden until there is something to show, so it is not seen whole before it comes in.
  place() {
    const { style } = this.element;
    this.held = undefined;
    if (this.strip === undefined) {
      style.maskImage = 'linear-gradient(transparent, transparent)';
    } else {
      this.hold(0);
    }
  }

  /** Holds one picture of the strip over the element. */
  hold(index) {
    if (index === this.held) {
      return;
    }
    this.held = index;
    const { style } = this.element;
    const { height, margin, tile, url, width } = this.strip;
    const [column, row] = [index % ACROSS, Math.floor(index / ACROSS)];
    if (REACHES_OUT) {
      const [left, top] = [column * tile[0], row * tile[1]];
      const around = [top, (ACROSS - 1) * tile[0] - left, (DOWN - 1) * tile[1] - top, left].join(' ');
      style.webkitMaskBoxImage = `url("${url}") ${around} fill / 0 / ${margin}px stretch`;
      style.maskImage = 'none';
      return;
    }
    style.maskImage = `url("${url}")`;
    style.maskSize = `${width * ACROSS}px ${height * DOWN}px`;
    style.maskPosition = `${-column * width - margin}px ${-row * height - margin}px`;
    style.maskRepeat = 'no-repeat';
    style.maskOrigin = 'border-box';
  }

  async tear({ settings, width, height, look }) {
    this.look = look;
    if (width === 0 || height === 0) {
      return;
    }
    this.busy = true;
    const margin = Math.ceil(overhang(this.element));
    const [across, down] = [width + margin * 2, height + margin * 2];
    const scale = Math.min(
      Math.min(devicePixelRatio, 2),
      Math.sqrt(PIXELS_MAX / (across * down * FRAMES)),
      SIDE_MAX / (across * ACROSS),
      SIDE_MAX / (down * DOWN),
    );
    const tile = [Math.max(Math.round(across * scale), 8), Math.max(Math.round(down * scale), 8)];
    const stage = getStage();
    stage.size(tile[0] * ACROSS, tile[1] * DOWN);
    draw ??= stage.program(FRAGMENT);
    const [scrap, spread] = settings;
    draw({ tile: [across, down], box: [width, height], margin: [margin, margin], scrap, spread });
    const canvas = document.createElement('canvas');
    canvas.width = stage.canvas.width;
    canvas.height = stage.canvas.height;
    canvas.getContext('2d').drawImage(stage.canvas, 0, 0);
    const file = pictureFile(canvas);
    if (file.size === 0) {
      this.busy = false;
      this.failed = true; // It is simply shown.
      return;
    }
    const url = URL.createObjectURL(file);
    const picture = new Image();
    picture.src = url;
    await picture.decode().catch(() => undefined); // Ready before it is used, or the element blinks.
    this.busy = false;
    const old = this.strip;
    this.strip = { url, tile, width: across, height: down, margin, settings: settings.join() };
    if (this.state === 'torn') {
      const held = this.held ?? 0;
      this.held = undefined;
      this.hold(held);
    }
    if (old !== undefined) {
      URL.revokeObjectURL(old.url);
    }
  }

  mend() {
    if (this.state === 'torn') {
      this.state = 'whole';
      this.before.forEach(([name, value]) => this.element.style.setProperty(name, value));
      this.rest();
    }
  }
}

// What is on a canvas as a PNG file, at once. `toBlob` waits until the page has nothing else to do, which took more than a
// second on a page where several shaders start together.
function pictureFile(canvas) {
  const letters = atob(canvas.toDataURL('image/png').split(',')[1] ?? '');
  const bytes = new Uint8Array(letters.length);
  for (let index = 0; index < letters.length; index += 1) {
    bytes[index] = letters.charCodeAt(index);
  }
  return new Blob([bytes], { type: 'image/png' });
}

// How far text can hang out of its element: half the size of its largest letters.
function overhang(element) {
  const sizes = [element, ...element.querySelectorAll('*')].map((one) => parseFloat(getComputedStyle(one).fontSize) / 2);
  return sizes.reduce((largest, size) => Math.max(largest, size), 0);
}

const torn = new Set();

function start() {
  const frame = (now) => {
    for (const one of torn) {
      if (one.element.isConnected) {
        one.frame(now);
      } else {
        if (one.strip !== undefined) {
          URL.revokeObjectURL(one.strip.url);
        }
        torn.delete(one);
      }
    }
    requestAnimationFrame(frame);
  };
  // When this frame of the page began, as the later ones are told: compiling shaders can have kept it busy since.
  frame(document.timeline.currentTime ?? performance.now());
}

onProperty('--torn', (element) => {
  if (getStage() === undefined) {
    return;
  }
  torn.add(new Torn(element));
  if (torn.size === 1) {
    start();
  }
});
