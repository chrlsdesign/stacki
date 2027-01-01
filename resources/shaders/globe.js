// Globe: the images of an element lie on a globe seen from above, and roll over its edge as the page is scrolled.
// Made by Stacki.
//
// An animation says how through three properties of the element, which the Anime.js editor can change:
//   '--globe'        how round it is: 0 is the flat page, 1 is a globe as wide as the window.
//   '--globe-tilt'   how far it leans: above 0 the images narrow towards the top, below 0 towards the bottom.
//   '--globe-speed'  how much rounder it gets with the speed of the scroll: 0 is not at all.
import { getStage, ImageLayer, imagesOf, onProperty, valueOf } from './images.js';

const ROUND = 0.85; // The angle from the middle of the window to its far edge when '--globe' is 1.
const ROUND_MAX = 1.3; // Further than this nothing but the edge is left.
const TILT_MAX = 1;
const FLAT = 0.004; // Less than this is not seen.
const CELLS = 24; // Each image is this many pieces across and down, enough to look round.

// Where a place of the page is on the globe, `at` counted from the middle of the window in halves of its longer side.
const VERTEX = `#version 300 es
  precision highp float;
  uniform vec4 box;
  uniform vec2 window, grow;
  uniform float angle, tilt, wide;
  out vec2 uv;
  out float facing;
  vec3 globe(vec2 at) {
    float east = clamp(at.x * angle / cos(tilt), -3.1, 3.1);
    float north = clamp(at.y * angle + tilt, -3.1, 3.1);
    vec3 place = vec3(sin(east) * cos(north), sin(north), cos(east) * cos(north));
    return vec3(place.x, place.y * cos(tilt) - place.z * sin(tilt), place.z * cos(tilt) + place.y * sin(tilt));
  }
  void main() {
    int corner = gl_VertexID % 6, cell = gl_VertexID / 6;
    vec2 step = vec2(corner == 1 || corner == 2 || corner == 4 ? 1.0 : 0.0, corner == 2 || corner == 4 || corner == 5 ? 1.0 : 0.0);
    vec2 part = (vec2(cell % ${CELLS}, cell / ${CELLS}) + step) / ${CELLS}.0;
    uv = mix(-grow, 1.0 + grow, part); // A little larger than the image, for a smooth edge.
    vec3 place = globe(box.xy + uv * box.zw);
    facing = place.z;
    gl_Position = vec4(place.xy * 2.4 / (3.4 - place.z) * wide / window, 0.0, 1.0);
  }`;

const FRAGMENT = `#version 300 es
  precision highp float;
  uniform sampler2D image;
  uniform vec2 size;
  uniform float corner;
  in vec2 uv;
  in float facing;
  out vec4 color;
  void main() {
    vec2 aside = (abs(uv - 0.5) - 0.5) * size + corner;
    float edge = length(max(aside, 0.0)) + min(max(aside.x, aside.y), 0.0) - corner;
    float pixel = max(fwidth(edge), 1e-4);
    vec4 found = texture(image, uv);
    color = found * clamp(0.5 - edge / pixel, 0.0, 1.0) * smoothstep(0.3, 0.55, facing); // It fades before its back.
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
  const names = ['box', 'window', 'grow', 'angle', 'tilt', 'wide', 'image', 'size', 'corner'];
  return { made, places: Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(made, name)])) };
}

// What is at the far edge of the window stays there, so a page as wide as the window still fills it.
function widthAt(angle) {
  return ((3.4 - Math.cos(angle)) / 2.4) * (1 / Math.sin(angle));
}

class Globe {
  constructor(element) {
    this.element = element;
    this.layers = imagesOf(element).map((image) => Object.assign(new ImageLayer(image), { state: 'empty' }));
    // It is as large as the window, and stays in it: what is drawn moves, not what it is drawn on.
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.cssText =
      'position:fixed;left:0;top:0;width:100vw;height:100vh;margin:0;padding:0;border:0;max-width:none;max-height:none;pointer-events:none';
    this.speed = 0;
  }

  frame(time) {
    const { element, layers } = this;
    const box = element.getBoundingClientRect();
    const near = box.bottom > -innerHeight / 2 && box.top < innerHeight * 1.5;
    if (!near || getStage() === undefined) {
      this.top = undefined;
      this.hide();
      return;
    }
    // In screens for each second, eased so that a wheel's steps are one movement.
    const speed = Math.abs(box.top - (this.top ?? box.top)) / innerHeight / time;
    this.top = box.top;
    this.speed += (Math.min(speed, 4) - this.speed) * Math.min(time * 5, 1);
    const round = valueOf(element, '--globe', 0);
    const angle = Math.min(round * (ROUND + this.speed * Math.max(valueOf(element, '--globe-speed', 0), 0) * 0.15), ROUND_MAX);
    if (!(angle > FLAT)) {
      this.hide();
      return;
    }
    const tilt = Math.min(Math.max(valueOf(element, '--globe-tilt', 0), -TILT_MAX), TILT_MAX) * Math.min(angle / ROUND, 1);
    const seen = layers.filter((layer) => this.ready(layer));
    const look = [angle.toFixed(4), tilt, innerWidth, innerHeight, ...seen.flatMap(({ box: { left, top, width } }) => [left, top, width])].join();
    if (look !== this.look) {
      this.look = look;
      this.draw(seen, angle, tilt);
    }
  }

  /** Whether an image can be drawn now. Each is read as it comes near, so a long page of them starts at once. */
  ready(layer) {
    layer.box = layer.image.getBoundingClientRect();
    const near = layer.box.bottom > -innerHeight && layer.box.top < innerHeight * 2 && layer.box.width > 0;
    if (!near || !layer.image.isConnected) {
      layer.hide();
      return false;
    }
    if (layer.state === 'empty' || (layer.state === 'ready' && layer.stale)) {
      void this.load(layer);
    }
    if (layer.state !== 'ready') {
      return false;
    }
    layer.show();
    return layer.shown; // Another effect may have the image just now.
  }

  async load(layer) {
    layer.state = 'loading';
    if (await layer.load()) {
      const { gl } = getStage();
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      layer.canvas.width = 1; // The one canvas of the globe shows it, this one only keeps its turn.
      layer.canvas.height = 1;
      const [corner] = getComputedStyle(layer.image).borderTopLeftRadius.split(' ');
      layer.corner = corner.endsWith('%') ? (parseFloat(corner) / 100) * layer.image.offsetWidth : parseFloat(corner);
      layer.state = 'ready';
      this.look = undefined;
    } else {
      layer.hide();
      layer.state = 'plain'; // It cannot be drawn, and stays the image it is.
    }
  }

  draw(seen, angle, tilt) {
    const { canvas, gl, size } = getStage();
    program ??= makeProgram(gl);
    const { made, places } = program;
    const density = Math.min(devicePixelRatio, 2);
    size(Math.round(innerWidth * density), Math.round(innerHeight * density));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(made);
    const half = Math.max(innerWidth, innerHeight) / 2;
    gl.uniform2f(places.window, innerWidth / 2 / half, innerHeight / 2 / half);
    gl.uniform1f(places.angle, angle);
    gl.uniform1f(places.tilt, tilt);
    gl.uniform1f(places.wide, widthAt(angle));
    gl.uniform1i(places.image, 0);
    gl.activeTexture(gl.TEXTURE0);
    for (const { box, corner, texture } of seen) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform4f(places.box, (box.left - innerWidth / 2) / half, (innerHeight / 2 - box.bottom) / half, box.width / half, box.height / half);
      gl.uniform2f(places.grow, 2 / box.width, 2 / box.height);
      gl.uniform2f(places.size, box.width, box.height);
      gl.uniform1f(places.corner, Math.min(corner, box.width / 2, box.height / 2));
      gl.drawArrays(gl.TRIANGLES, 0, CELLS * CELLS * 6);
    }
    gl.disable(gl.BLEND);
    this.show();
  }

  show() {
    const { canvas, element } = this;
    const drawn = getStage().canvas;
    canvas.width = drawn.width;
    canvas.height = drawn.height;
    canvas.getContext('2d').drawImage(drawn, 0, 0);
    canvas.style.opacity = getComputedStyle(element).opacity;
    if (!canvas.isConnected) {
      element.after(canvas);
    }
    // Inside an element that is moved or scaled, "fixed" is fixed to that element and not to the window.
    const { left, top } = canvas.getBoundingClientRect();
    if (Math.abs(left) > 0.5 || Math.abs(top) > 0.5) {
      canvas.style.left = `${parseFloat(canvas.style.left) - left}px`;
      canvas.style.top = `${parseFloat(canvas.style.top) - top}px`;
      this.look = undefined;
    }
  }

  hide() {
    if (this.canvas.isConnected) {
      this.canvas.remove();
    }
    this.layers.forEach((layer) => layer.hide());
    this.look = undefined;
  }
}

const globes = new Set();

function start() {
  let last = performance.now();
  const frame = (now) => {
    const time = Math.min(Math.max(now - last, 4) / 1000, 0.1);
    last = now;
    for (const globe of globes) {
      if (globe.element.isConnected) {
        globe.frame(time);
      } else {
        globe.hide();
        globes.delete(globe);
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

onProperty('--globe', (element) => {
  if (getStage() !== undefined) {
    globes.add(new Globe(element));
    if (globes.size === 1) {
      start();
    }
  }
});
