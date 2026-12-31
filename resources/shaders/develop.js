// Develop: an image that flows into view out of nothing, as ink spreads in water. Made by Stacki.
//
// An animation says how much through three properties of the element, which the Anime.js editor can change:
//   '--develop'         how much of the image is there: 0 is nothing, 1 is all of it.
//   '--develop-size'    how large the drops are that it spreads in: 0.1 is fine, 1 is as large as the image.
//   '--develop-fringe'  how far the colors come apart where it is spreading: 0 is not at all.
import { getStage, ImageLayer, imagesOf, onProperty, valueOf } from './images.js';

const FRAGMENT = `
  uniform sampler2D image;
  uniform float shown, size, fringe, ratio;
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
  float clouds(vec2 at) {
    return cloud(at) * 0.55 + cloud(at * 2.1 + 7.0) * 0.3 + cloud(at * 4.3 + 19.0) * 0.15;
  }
  void main() {
    vec2 at = vec2(uv.x * ratio, uv.y) / size;
    // The clouds bend each other, which is what looks like ink and not like fog.
    vec2 bend = vec2(clouds(at + vec2(shown * 0.6, 3.0)), clouds(at + vec2(11.0, -shown * 0.6))) - 0.5;
    float turn = clamp((clouds(at * 0.8 + bend * 1.8) - 0.18) / 0.64, 0.0, 1.0) * 0.7 + length(uv - 0.5) * 0.42;
    // From 0, where a place is still empty, to 1, where the picture has come to rest.
    float ready = clamp((shown * 1.6 - turn) / 0.6, 0.0, 1.0);
    float loose = (1.0 - ready) * (1.0 - ready);
    vec2 place = uv + bend * loose * 0.55;
    vec2 apart = normalize(bend + 1e-4) * loose * fringe * 0.12;
    float ink = smoothstep(0.0, 0.22, ready);
    vec4 middle = texture(image, place);
    color = vec4(texture(image, place + apart).r, middle.g, texture(image, place - apart).b, middle.a) * ink;
  }`;

let draw;

class DevelopingImage {
  constructor(element, image) {
    this.element = element;
    this.layer = new ImageLayer(image);
    this.layer.first = true; // Another effect would show the image before it is there.
    this.state = 'empty';
  }

  get shown() {
    return valueOf(this.element, '--develop', 1);
  }

  frame() {
    const { layer, shown } = this;
    if (shown >= 1 || this.state === 'plain' || getStage() === undefined) {
      layer.hide();
      this.look = undefined;
      return;
    }
    if (this.state === 'empty' || (this.state === 'ready' && layer.stale)) {
      void this.prepare();
    }
    if (this.state === 'ready') {
      const uniforms = {
        shown: Math.max(shown, 0),
        size: Math.max(valueOf(this.element, '--develop-size', 0.4), 0.02),
        fringe: valueOf(this.element, '--develop-fringe', 0),
      };
      const look = Object.values(uniforms).join();
      if (look !== this.look) {
        this.look = look;
        const stage = getStage();
        stage.size(layer.width, layer.height);
        draw ??= stage.program(FRAGMENT);
        draw({ ...uniforms, image: layer.texture, ratio: layer.width / layer.height });
        layer.paint();
        return;
      }
    }
    layer.show(); // Empty until there is something to draw, so the image is not seen before it develops.
  }

  async prepare() {
    this.state = 'loading';
    this.look = undefined;
    this.state = (await this.layer.load()) ? 'ready' : 'plain'; // One that cannot be drawn is simply shown.
  }
}

const images = new Set();

function start() {
  const frame = () => {
    for (const image of images) {
      if (image.layer.image.isConnected) {
        image.frame();
      } else {
        image.layer.hide();
        images.delete(image);
      }
    }
    requestAnimationFrame(frame);
  };
  frame();
}

onProperty('--develop', (element) => {
  if (getStage() === undefined) {
    return;
  }
  const first = images.size === 0;
  imagesOf(element).forEach((image) => images.add(new DevelopingImage(element, image)));
  if (first && images.size > 0) {
    start();
  }
});
