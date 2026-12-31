// Liquid: an image that is stirred by the pointer like the surface of water, and settles again. Made by Stacki.
//
// An animation says how much through three properties of the element, which the Anime.js editor can change:
//   '--liquid'         how far the image is carried along: 0 is still, 1 is liquid.
//   '--liquid-size'    how wide the pointer stirs, as a part of the image: 0.2 is a fifth.
//   '--liquid-fringe'  how far the colors come apart where it moves: 0 is not at all.
import { getStage, ImageLayer, imagesOf, onProperty, valueOf } from './images.js';

const CELLS = 144; // Along the longer side. The water is simulated on this grid and drawn smoothly.
const PRESSURE_STEPS = 14;
const SETTLE_SECONDS = 0.9;
const SPEED_MAX = 3; // Images for each second. A faster pointer only tears.
const REST_SECONDS = 5; // By then nothing is seen to move.

const SHADERS = {
  // The pointer drags the water along the line it moved since the last frame.
  stir: `
    uniform sampler2D flow; uniform vec2 from, to, push; uniform float size, ratio;
    void main() {
      vec2 along = (to - from) * vec2(ratio, 1.0);
      vec2 point = (uv - from) * vec2(ratio, 1.0);
      float part = clamp(dot(point, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
      float near = length(point - along * part) / size;
      vec2 speed = texture(flow, uv).xy;
      color = vec4(mix(speed, push, exp(-near * near * 4.0) * min(length(push), 1.0)), 0.0, 1.0);
    }`,
  // Water carries its own speed along.
  carry: `
    uniform sampler2D flow; uniform float time, calm;
    void main() {
      color = vec4(texture(flow, uv - texture(flow, uv).xy * time).xy * calm, 0.0, 1.0);
    }`,
  // Where more flows in than out. Speeds are in images for each second, so a cell is as many as fit in one.
  crowding: `
    uniform sampler2D flow; uniform vec2 cell;
    void main() {
      float across = texture(flow, uv + vec2(cell.x, 0.0)).x - texture(flow, uv - vec2(cell.x, 0.0)).x;
      float up = texture(flow, uv + vec2(0.0, cell.y)).y - texture(flow, uv - vec2(0.0, cell.y)).y;
      color = vec4(0.5 * (across / cell.x * cell.y + up), 0.0, 0.0, 1.0);
    }`,
  pressure: `
    uniform sampler2D pressed, crowded; uniform vec2 cell;
    void main() {
      float around = texture(pressed, uv + vec2(cell.x, 0.0)).x + texture(pressed, uv - vec2(cell.x, 0.0)).x
        + texture(pressed, uv + vec2(0.0, cell.y)).x + texture(pressed, uv - vec2(0.0, cell.y)).x;
      color = vec4((around - texture(crowded, uv).x) * 0.25, 0.0, 0.0, 1.0);
    }`,
  // Water cannot be squeezed, so it swirls aside instead: this is what makes it look like water.
  release: `
    uniform sampler2D flow, pressed; uniform vec2 cell;
    void main() {
      float across = texture(pressed, uv + vec2(cell.x, 0.0)).x - texture(pressed, uv - vec2(cell.x, 0.0)).x;
      float up = texture(pressed, uv + vec2(0.0, cell.y)).x - texture(pressed, uv - vec2(0.0, cell.y)).x;
      color = vec4(texture(flow, uv).xy - 0.5 * vec2(across * cell.x / cell.y, up), 0.0, 1.0);
    }`,
  // How far each point of the image has been carried, drifting back to where it belongs.
  drift: `
    uniform sampler2D moved, flow; uniform float time, calm;
    void main() {
      vec2 step = texture(flow, uv).xy * time;
      vec2 next = (texture(moved, uv - step).xy - step) * calm;
      color = vec4(next * min(1.0, 0.35 / max(length(next), 1e-4)), 0.0, 1.0);
    }`,
  show: `
    uniform sampler2D image, moved; uniform float amount, fringe;
    void main() {
      vec2 offset = texture(moved, uv).xy * amount;
      vec4 middle = texture(image, uv + offset);
      color = vec4(texture(image, uv + offset * (1.0 + fringe)).r, middle.g, texture(image, uv + offset * (1.0 - fringe)).b, middle.a);
    }`,
};

let programs;
const surfaces = new Set();
let running = false;

class LiquidImage {
  constructor(element, image) {
    this.element = element;
    this.layer = new ImageLayer(image);
    this.state = 'empty';
    this.rest = 0;
  }

  get amount() {
    return valueOf(this.element, '--liquid', 0);
  }

  /** `from` and `to` are where the pointer was and is, from the image's lower left corner, 0 to 1. */
  stir(from, to, seconds) {
    this.rest = REST_SECONDS;
    this.pointer ??= { from, seconds: 0 };
    this.pointer.to = to;
    this.pointer.seconds += seconds;
    if (this.state === 'empty' || (this.state === 'ready' && this.layer.stale)) {
      void this.prepare();
    }
  }

  async prepare() {
    this.state = 'loading';
    if (!(await this.layer.load())) {
      this.layer.hide();
      this.state = 'plain'; // It cannot be drawn, and stays the image it is.
      return;
    }
    const { buffer, free } = getStage();
    Object.values(this.water ?? {}).forEach(free);
    const { width, height } = this.layer;
    const scale = CELLS / Math.max(width, height);
    const cells = [Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale))];
    const names = ['flow', 'moved', 'pressed', 'crowded', 'spare'];
    this.water = Object.fromEntries(names.map((name) => [name, buffer(...cells)]));
    this.cell = cells.map((count) => 1 / count);
    this.state = 'ready';
    run();
  }

  // Draws the next state of `name` in the spare buffer, which then takes its place.
  step(program, name, uniforms) {
    const { water } = this;
    programs[program](uniforms, water.spare);
    [water[name], water.spare] = [water.spare, water[name]];
  }

  frame(time) {
    const { water, cell, layer } = this;
    this.rest -= time;
    if (this.amount <= 0 || this.rest <= 0) {
      return false;
    }
    if (this.pointer) {
      const { from, to, seconds } = this.pointer;
      const push = to.map((value, index) => Math.min(Math.max((value - from[index]) / Math.max(seconds, 1 / 120), -SPEED_MAX), SPEED_MAX));
      const size = Math.max(valueOf(this.element, '--liquid-size', 0.2), 0.01);
      this.step('stir', 'flow', { flow: water.flow.texture, from, to, push, size, ratio: layer.width / layer.height });
      this.pointer = undefined;
    }
    this.step('carry', 'flow', { flow: water.flow.texture, time, calm: Math.exp(-time / SETTLE_SECONDS) });
    programs.crowding({ flow: water.flow.texture, cell }, water.crowded);
    for (let count = 0; count < PRESSURE_STEPS; count += 1) {
      this.step('pressure', 'pressed', { pressed: water.pressed.texture, crowded: water.crowded.texture, cell });
    }
    this.step('release', 'flow', { flow: water.flow.texture, pressed: water.pressed.texture, cell });
    this.step('drift', 'moved', { moved: water.moved.texture, flow: water.flow.texture, time, calm: Math.exp(-time / SETTLE_SECONDS) });
    getStage().size(layer.width, layer.height);
    const fringe = valueOf(this.element, '--liquid-fringe', 0);
    programs.show({ image: layer.texture, moved: water.moved.texture, amount: this.amount, fringe });
    layer.paint();
    return true;
  }

  stop() {
    this.layer.hide();
    if (this.water) {
      Object.values(this.water).forEach(getStage()?.free ?? (() => {}));
    }
    this.water = undefined;
    this.pointer = undefined;
    this.state = this.state === 'plain' ? 'plain' : 'empty';
  }
}

// Draws only while something moves: a page at rest costs nothing.
function run() {
  if (running) {
    return;
  }
  running = true;
  let last = performance.now();
  const frame = (now) => {
    const time = Math.min(Math.max(now - last, 1) / 1000, 1 / 30);
    last = now;
    let moving = false;
    for (const surface of surfaces) {
      if (surface.state !== 'ready') {
        continue;
      }
      if (getStage() !== undefined && surface.layer.image.isConnected && surface.frame(time)) {
        moving = true;
      } else {
        surface.stop();
      }
    }
    running = moving;
    if (moving) {
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);
}

let pointer;

function follow({ clientX, clientY, timeStamp }) {
  const before = pointer ?? { clientX, clientY, timeStamp };
  pointer = { clientX, clientY, timeStamp };
  for (const surface of surfaces) {
    if (surface.amount <= 0) {
      continue;
    }
    const box = surface.layer.image.getBoundingClientRect();
    const isInside = (point) => point.clientX >= box.left && point.clientX <= box.right && point.clientY >= box.top && point.clientY <= box.bottom;
    if (isInside(pointer) && box.width > 0 && box.height > 0) {
      const place = (point) => [(point.clientX - box.left) / box.width, 1 - (point.clientY - box.top) / box.height];
      // A pointer that comes in from elsewhere starts at the edge, not with a splash from wherever it was.
      const from = isInside(before) ? before : pointer;
      surface.stir(place(from), place(pointer), Math.min((timeStamp - before.timeStamp) / 1000, 0.1));
    }
  }
}

onProperty('--liquid', (element) => {
  const stage = getStage();
  if (stage === undefined) {
    return;
  }
  if (programs === undefined) {
    programs = Object.fromEntries(Object.entries(SHADERS).map(([name, source]) => [name, stage.program(source)]));
    addEventListener('pointermove', follow, { passive: true });
  }
  imagesOf(element).forEach((image) => surfaces.add(new LiquidImage(element, image)));
});
