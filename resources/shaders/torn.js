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
const PIXELS_MAX = 4e6; // All pictures together. More takes longer to make than a page may wait.
const SIDE_MAX = 4096; // What every device can draw.

const FRAGMENT = `
  uniform vec2 tile;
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
    vec2 at = vec2(part.x * tile.x / tile.y, part.y) / scrap;
    // Large pieces with a rough edge: the small noise only shows where the large one is about to give way.
    float paper = cloud(at) * 0.55 + cloud(at * 2.7 + 31.0) * 0.27 + cloud(at * 7.3 + 57.0) * 0.18;
    float wait = abs(part.x - 0.5) * 2.0 * spread + clamp((paper - 0.2) / 0.6, 0.0, 1.0);
    float soft = 0.05;
    color = vec4(smoothstep(0.0, soft, shown * (1.0 + spread + soft) - wait));
  }`;

let draw;

class Torn {
  constructor(element) {
    this.element = element;
    this.state = 'whole';
  }

  frame() {
    const { element } = this;
    const shown = valueOf(element, '--torn', 1);
    if (shown >= 1 || getStage() === undefined) {
      this.mend();
      return;
    }
    const look = [valueOf(element, '--torn-size', 0.3), valueOf(element, '--torn-spread', 1), element.offsetWidth, element.offsetHeight].join();
    if (look !== this.look && !this.busy) {
      void this.tear(look);
    }
    if (this.state === 'whole') {
      this.state = 'torn';
      this.before = ['mask-image', 'mask-size', 'mask-position', 'mask-repeat'].map((name) => [name, element.style.getPropertyValue(name)]);
      this.place();
    }
    const index = Math.round(Math.max(shown, 0) * (FRAMES - 1));
    if (this.strip !== undefined) {
      element.style.maskPosition = `${((index % ACROSS) / (ACROSS - 1)) * 100}% ${(Math.floor(index / ACROSS) / (DOWN - 1)) * 100}%`;
    }
  }

  // Hidden until there is something to show, so it is not seen whole before it comes in.
  place() {
    const { style } = this.element;
    style.maskImage = this.strip === undefined ? 'linear-gradient(transparent, transparent)' : `url("${this.strip}")`;
    style.maskSize = this.strip === undefined ? 'auto' : `${ACROSS * 100}% ${DOWN * 100}%`;
    style.maskRepeat = 'no-repeat';
  }

  async tear(look) {
    this.look = look;
    const { element } = this;
    const [width, height] = [element.offsetWidth, element.offsetHeight];
    if (width === 0 || height === 0) {
      return;
    }
    this.busy = true;
    const scale = Math.min(
      Math.min(devicePixelRatio, 2),
      Math.sqrt(PIXELS_MAX / (width * height * FRAMES)),
      SIDE_MAX / (width * ACROSS),
      SIDE_MAX / (height * DOWN),
    );
    const tile = [Math.max(Math.round(width * scale), 8), Math.max(Math.round(height * scale), 8)];
    const stage = getStage();
    stage.size(tile[0] * ACROSS, tile[1] * DOWN);
    draw ??= stage.program(FRAGMENT);
    draw({ tile, scrap: Math.max(valueOf(element, '--torn-size', 0.3), 0.01), spread: Math.max(valueOf(element, '--torn-spread', 1), 0) });
    const canvas = document.createElement('canvas');
    canvas.width = stage.canvas.width;
    canvas.height = stage.canvas.height;
    canvas.getContext('2d').drawImage(stage.canvas, 0, 0);
    const file = await new Promise((done) => canvas.toBlob(done));
    const strip = file === null ? undefined : URL.createObjectURL(file);
    if (strip !== undefined) {
      const picture = new Image();
      picture.src = strip;
      await picture.decode().catch(() => undefined); // Ready before it is used, or the element blinks.
    }
    const old = this.strip;
    this.strip = strip;
    this.busy = false;
    if (this.state === 'torn') {
      this.place();
    }
    if (old !== undefined) {
      URL.revokeObjectURL(old);
    }
  }

  mend() {
    if (this.state === 'torn') {
      this.state = 'whole';
      this.before.forEach(([name, value]) => this.element.style.setProperty(name, value));
    }
  }
}

const torn = new Set();

function start() {
  const frame = () => {
    for (const one of torn) {
      if (one.element.isConnected) {
        one.frame();
      } else {
        if (one.strip !== undefined) {
          URL.revokeObjectURL(one.strip);
        }
        torn.delete(one);
      }
    }
    requestAnimationFrame(frame);
  };
  frame();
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
