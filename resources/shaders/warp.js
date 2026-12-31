// Warp: an image that comes in curved like a sheet of paper, flattens, and bends again as the page is scrolled fast.
// Made by Stacki.
//
// An animation says how much through three properties of the element, which the Anime.js editor can change:
//   '--warp'         how far the image is curved: 0 is flat, and below 0 it curves the other way.
//   '--warp-speed'   how much it bends with the speed of the scroll: 0 is not at all.
//   '--warp-fringe'  how far the colors come apart where it is curved: 0 is not at all.
import { getStage, ImageLayer, imagesOf, onProperty, valueOf } from './images.js';

const MARGIN = 0.3; // Room around the image for its curved edges, as a part of its size.
const FLAT = 0.004; // Less than this is not seen.

const FRAGMENT = `
  uniform sampler2D image;
  uniform vec2 size;
  uniform float curve, fringe, corner;
  // The picture at a place of the canvas, -1 to 1 across the flat image.
  vec4 picture(vec2 at) {
    float y = at.y + curve * 0.32 * (1.0 - at.x * at.x);
    float x = at.x / (1.0 - curve * 0.22 * y);
    vec2 aside = (abs(vec2(x, y)) - 1.0) * size * 0.5 + corner;
    float edge = length(max(aside, 0.0)) + min(max(aside.x, aside.y), 0.0) - corner;
    return texture(image, vec2(x, y) * 0.5 + 0.5) * clamp(0.5 - edge, 0.0, 1.0);
  }
  void main() {
    vec2 at = (uv * 2.0 - 1.0) * ${1 + 2 * MARGIN};
    vec2 apart = vec2(0.0, curve * fringe * 0.12);
    vec4 middle = picture(at);
    vec4 red = picture(at + apart), blue = picture(at - apart);
    color = vec4(red.r, middle.g, blue.b, max(middle.a, max(red.a, blue.a) * 0.6));
  }`;

let draw;

class WarpedImage extends ImageLayer {
  constructor(element, image) {
    super(image);
    this.element = element;
    this.state = 'empty';
    this.speed = 0;
  }

  // The canvas is larger than the image, and its corners are drawn round, so they bend along.
  show() {
    super.show();
    const { canvas, image } = this;
    const [width, height] = [image.offsetWidth, image.offsetHeight];
    const [originX = 0, originY = 0] = canvas.style.transformOrigin.split(' ').map(parseFloat);
    Object.assign(canvas.style, {
      left: `${image.offsetLeft - width * MARGIN}px`,
      top: `${image.offsetTop - height * MARGIN}px`,
      width: `${width * (1 + 2 * MARGIN)}px`,
      height: `${height * (1 + 2 * MARGIN)}px`,
      transformOrigin: `${originX + width * MARGIN}px ${originY + height * MARGIN}px`,
      padding: '0',
      borderWidth: '0',
      borderRadius: '0',
      boxShadow: 'none',
      clipPath: 'none',
      backgroundColor: 'transparent',
    });
  }

  frame(time) {
    const { element, image } = this;
    const box = image.getBoundingClientRect();
    if (getStage() === undefined || box.bottom < -innerHeight || box.top > innerHeight * 2 || box.width === 0) {
      this.top = undefined;
      this.hide();
      return;
    }
    if (this.state === 'empty' || (this.state === 'ready' && this.stale)) {
      void this.prepare();
    }
    // In screens for each second, eased so that a wheel's steps are one movement.
    const speed = (box.top - (this.top ?? box.top)) / innerHeight / time;
    this.top = box.top;
    this.speed += (Math.min(Math.max(speed, -4), 4) - this.speed) * Math.min(time * 7, 1);
    const curve = Math.min(Math.max(valueOf(element, '--warp', 0) - this.speed * valueOf(element, '--warp-speed', 0) * 0.5, -1.4), 1.4);
    if (this.state !== 'ready') {
      return;
    }
    if (Math.abs(curve) < FLAT) {
      this.hide();
      return;
    }
    const stage = getStage();
    const { height, texture, width } = this;
    const round = ([length], whole) => (length.endsWith('%') ? (parseFloat(length) / 100) * whole : (parseFloat(length) / image.offsetWidth) * whole);
    stage.size(this.canvas.width, this.canvas.height);
    draw ??= stage.program(FRAGMENT);
    const corner = Math.min(round(getComputedStyle(image).borderTopLeftRadius.split(' '), width), width / 2, height / 2);
    draw({ image: texture, size: [width, height], curve, fringe: valueOf(element, '--warp-fringe', 0), corner });
    const pencil = this.canvas.getContext('2d');
    pencil.clearRect(0, 0, this.canvas.width, this.canvas.height);
    pencil.drawImage(stage.canvas, 0, 0);
    this.show();
  }

  async prepare() {
    this.state = 'loading';
    if (await this.load()) {
      this.canvas.width = Math.round(this.width * (1 + 2 * MARGIN));
      this.canvas.height = Math.round(this.height * (1 + 2 * MARGIN));
      this.state = 'ready';
    } else {
      this.hide();
      this.state = 'plain'; // It cannot be drawn, and stays the image it is.
    }
  }
}

const images = new Set();

function start() {
  let last = performance.now();
  const frame = (now) => {
    const time = Math.min(Math.max(now - last, 4) / 1000, 0.1);
    last = now;
    for (const image of images) {
      if (image.image.isConnected) {
        image.frame(time);
      } else {
        image.hide();
        images.delete(image);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

onProperty('--warp', (element) => {
  if (getStage() === undefined) {
    return;
  }
  const first = images.size === 0;
  imagesOf(element).forEach((image) => images.add(new WarpedImage(element, image)));
  if (first && images.size > 0) {
    start();
  }
});
