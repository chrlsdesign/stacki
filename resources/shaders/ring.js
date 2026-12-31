// Ring: the images of an element stand in a circle like the pages of a round book, and turn. Made by Stacki.
//
// An animation says how much through three properties of the element, which the Anime.js editor can change:
//   '--ring'       how far it has turned: 1 is all the way around.
//   '--ring-bend'  how much each picture curves: 0 is flat. Turning fast bends them more.
//   '--ring-blur'  how far the back is out of focus, with its colors coming apart: 0 is sharp.
//
// The ring is as large as fits in the element, so give the element the height you want.
import { getStage, ImageLayer, imagesOf, onProperty, valueOf } from './images.js';

const CARDS_MIN = 26; // Fewer images are shown several times over, or the ring has gaps.
const CARD_HEIGHT = 0.78; // Measured by the radius of the ring, as every length here is.
const CARD_WIDTH_MAX = 0.62;
const VIEW_FROM_ABOVE = 0.3; // In radians.
const DISTANCE = 3.6;
const HEIGHT = 1.5; // Of all of the ring as it is seen, so of its front and its back together.
const HEIGHT_ABOVE = 0.16; // The front hangs lower than the back stands up.
const COLUMNS = 24; // Enough for a curve without corners.

const VERTEX = `#version 300 es
uniform float angle, bend, wide;
uniform vec2 scale;
out vec2 place;
out float back;
void main() {
  int corner = gl_VertexID % 6;
  float column = float(gl_VertexID / 6 + (corner == 1 || corner == 3 || corner == 4 ? 1 : 0)) / ${COLUMNS}.0;
  float row = corner == 2 || corner == 4 || corner == 5 ? 1.0 : 0.0;
  // A little larger than the picture, for its blurred edge.
  place = (vec2(column, row) - 0.5) * 1.2 + 0.5;
  float turned = angle + bend * place.x * place.x;
  float reach = 1.0 - wide * (1.0 - place.x);
  vec3 at = vec3(sin(turned) * reach, (place.y - 0.5) * ${CARD_HEIGHT}, cos(turned) * reach);
  float up = cos(${VIEW_FROM_ABOVE}), over = sin(${VIEW_FROM_ABOVE});
  vec3 seen = vec3(at.x, at.y * up - at.z * over, at.y * over + at.z * up);
  back = 0.5 - 0.5 * seen.z;
  float away = 1.0 - seen.z / ${DISTANCE};
  gl_Position = vec4((seen.xy + vec2(0.0, ${HEIGHT_ABOVE} * away)) * scale, 0.0, away);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform float blur, wide;
in vec2 place;
in float back;
out vec4 color;
// Which smaller copy of the picture is read, so a card seen from the side does not flicker.
float copyFor(vec2 at) {
  vec2 across = dFdx(at) * vec2(textureSize(image, 0)), down = dFdy(at) * vec2(textureSize(image, 0));
  float most = max(dot(across, across), dot(down, down)), least = min(dot(across, across), dot(down, down));
  return 0.5 * log2(max(least + 0.1 * most, 1.0));
}
// How far outside the rounded corners a place is.
float edgeAt(vec2 at) {
  vec2 size = vec2(wide, ${CARD_HEIGHT});
  vec2 aside = abs(at - 0.5) * size - size * 0.5 + 0.035;
  return length(max(aside, 0.0)) + min(max(aside.x, aside.y), 0.0) - 0.035;
}
// The picture, sharp or soft. grain and copy say how large a pixel is in it.
vec4 picture(vec2 at, float soft, float grain, float copy) {
  float edge = edgeAt(at);
  float line = grain + soft * 0.25;
  float shown = 1.0 - smoothstep(-line, line * 0.5, edge);
  float detail = log2(max(soft * float(textureSize(image, 0).y) * 0.5, 1.0));
  vec2 inside = clamp(gl_FrontFacing ? at : vec2(1.0 - at.x, at.y), 0.0, 1.0);
  return textureLod(image, inside, max(detail, copy)) * shown;
}
void main() {
  float soft = blur * (back * back * 0.14 + (1.0 - place.x) * 0.05);
  // Worked out before any branch: a pixel's size is only known where its neighbours do the same.
  float grain = fwidth(edgeAt(place)), copy = copyFor(place);
  if (soft < 0.002) {
    color = picture(place, 0.0, grain, copy); // In focus, which is most of what is in front.
    return;
  }
  vec4 sum = vec4(0.0);
  for (int count = 0; count < 3; count += 1) {
    float aside = (float(count) - 1.0) * soft;
    vec4 middle = picture(place + vec2(aside, 0.0), soft, grain, copy);
    float red = picture(place + vec2(aside + soft * 0.9, soft * 0.2), soft, grain, copy).r;
    float blue = picture(place + vec2(aside - soft * 0.9, -soft * 0.2), soft, grain, copy).b;
    sum += vec4(red, middle.g, blue, middle.a);
  }
  color = sum / 3.0;
  color.a = max(color.a, max(color.r, max(color.g, color.b)));
}`;

let program;

function makeProgram(gl) {
  const made = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  const names = ['angle', 'bend', 'wide', 'scale', 'image', 'blur'];
  return { made, places: Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(made, name)])) };
}

class Ring {
  constructor(element) {
    this.element = element;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.cssText = 'position:absolute;margin:0;padding:0;border:0;max-width:none;max-height:none;pointer-events:none';
    this.state = 'empty';
    this.speed = 0;
  }

  /** Draws the ring when it is on the screen. */
  frame(time) {
    const { element } = this;
    const box = element.getBoundingClientRect();
    const seen = box.bottom > 0 && box.top < innerHeight && element.offsetWidth > 0 && element.offsetHeight > 0;
    if (!seen || getStage() === undefined) {
      this.turned = undefined;
      if (getStage() === undefined) {
        this.hide();
      }
      return;
    }
    if (this.state === 'empty') {
      void this.prepare();
    }
    if (this.state !== 'ready') {
      return;
    }
    const turned = valueOf(element, '--ring', 0);
    const speed = (turned - (this.turned ?? turned)) / time;
    this.turned = turned;
    this.speed += (speed - this.speed) * Math.min(time * 8, 1);
    // Drawn again only when something about it is different.
    const look = [
      turned,
      this.speed.toFixed(3),
      valueOf(element, '--ring-bend', 0),
      valueOf(element, '--ring-blur', 0),
      element.offsetWidth,
      element.offsetHeight,
    ];
    if (look.join() !== this.look) {
      this.look = look.join();
      this.draw(turned);
    }
  }

  async prepare() {
    this.state = 'loading';
    const { gl } = getStage();
    const layers = imagesOf(this.element).map((image) => new ImageLayer(image));
    const loaded = await Promise.all(layers.map((layer) => layer.load()));
    if (getStage() === undefined) {
      return;
    }
    // One that cannot be drawn stays the image it is, in its own place.
    this.pictures = layers.filter((_, index) => loaded[index]);
    if (this.pictures.length === 0) {
      return;
    }
    for (const { texture } of this.pictures) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    this.state = 'ready';
  }

  draw(turned) {
    const { element, pictures } = this;
    const { canvas, gl, size } = getStage();
    program ??= makeProgram(gl);
    const { made, places } = program;
    // As wide as the element, and no higher than a ring that wide is.
    const width = element.offsetWidth;
    const height = Math.min(element.offsetHeight, width * 0.47 * HEIGHT);
    const density = Math.min(devicePixelRatio, 2);
    size(Math.round(width * density), Math.round(height * density));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(made);
    const unit = Math.min(width * 0.47, height / HEIGHT);
    gl.uniform2f(places.scale, (unit * 2) / width, (unit * 2) / height);
    gl.uniform1f(places.blur, Math.max(valueOf(element, '--ring-blur', 0), 0));
    gl.uniform1f(places.bend, valueOf(element, '--ring-bend', 0) + Math.min(Math.max(this.speed * 0.9, -0.7), 0.7));
    gl.uniform1i(places.image, 0);
    gl.activeTexture(gl.TEXTURE0);
    const count = pictures.length * Math.max(1, Math.ceil(CARDS_MIN / pictures.length));
    const cards = Array.from({ length: count }, (_, index) => ({ angle: (index / count + turned) * Math.PI * 2, picture: pictures[index % pictures.length] }));
    // From the back to the front, so each covers what is behind it.
    for (const { angle, picture } of cards.sort((left, right) => Math.cos(left.angle) - Math.cos(right.angle))) {
      gl.bindTexture(gl.TEXTURE_2D, picture.texture);
      gl.uniform1f(places.angle, angle);
      gl.uniform1f(places.wide, Math.min((CARD_HEIGHT * picture.width) / picture.height, CARD_WIDTH_MAX));
      gl.drawArrays(gl.TRIANGLES, 0, COLUMNS * 6);
    }
    gl.disable(gl.BLEND);
    this.show(width, height);
  }

  show(width, height) {
    const { canvas, element, pictures } = this;
    const drawn = getStage().canvas;
    canvas.width = drawn.width;
    canvas.height = drawn.height;
    canvas.getContext('2d').drawImage(drawn, 0, 0);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.style.left = `${element.offsetLeft}px`;
    canvas.style.top = `${element.offsetTop + (element.offsetHeight - height) / 2}px`;
    canvas.style.opacity = getComputedStyle(element).opacity;
    if (!canvas.isConnected) {
      element.after(canvas);
      // Hidden to the eye alone: they still have their places and their alternative texts.
      pictures.forEach(({ image }) => (image.style.maskImage = 'linear-gradient(transparent, transparent)'));
    }
  }

  hide() {
    if (this.canvas.isConnected) {
      this.canvas.remove();
      this.pictures.forEach(({ image }) => image.style.removeProperty('mask-image'));
    }
  }
}

const rings = new Set();

function start() {
  let last = performance.now();
  const frame = (now) => {
    const time = Math.min(Math.max(now - last, 1) / 1000, 0.1);
    last = now;
    for (const ring of rings) {
      if (ring.element.isConnected) {
        ring.frame(time);
      } else {
        ring.canvas.remove();
        rings.delete(ring);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

onProperty('--ring', (element) => {
  if (getStage() !== undefined) {
    rings.add(new Ring(element));
    if (rings.size === 1) {
      start();
    }
  }
});
