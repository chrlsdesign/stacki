// Draws images of the page with WebGL, for the shader effects beside this file. Made by Stacki; change it as you like.
//
// The real <img> stays in the page and in charge: a canvas of the same size lies on top of it only while an effect has
// something to show. Without WebGL 2, for people who ask for less motion, and for an image another site does not share,
// nothing is drawn and the page is as it was.

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

// What the canvas takes from its image, so other animations and hover styles of the image still show.
const COPIED = [
  'opacity',
  'transform',
  'transformOrigin',
  'translate',
  'rotate',
  'scale',
  'filter',
  'clipPath',
  'mixBlendMode',
  'zIndex',
  'borderRadius',
  'boxShadow',
  'boxSizing',
  'padding',
  'borderWidth',
  'borderStyle',
  'borderColor',
  'backgroundColor',
];

/** Calls `found` once for each element an animation gives `property`, such as '--liquid', now or later. */
export function onProperty(property, found) {
  if (REDUCED) {
    return;
  }
  const known = new WeakSet();
  const look = (element) => {
    if (!known.has(element) && element.style?.getPropertyValue(property)) {
      known.add(element);
      found(element);
    }
  };
  document.querySelectorAll('[style]').forEach(look);
  new MutationObserver((changes) => changes.forEach(({ target }) => look(target))).observe(document, {
    attributes: true,
    attributeFilter: ['style'],
    subtree: true,
  });
}

/** The number an animation has `property` at right now. */
export function valueOf(element, property, otherwise) {
  const value = parseFloat(element.style.getPropertyValue(property));
  return Number.isFinite(value) ? value : otherwise;
}

export function imagesOf(element) {
  return element.matches('img') ? [element] : [...element.querySelectorAll('img')];
}

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID == 1 ? 2.0 : 0.0, gl_VertexID == 2 ? 2.0 : 0.0);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

let stage;

/** The one WebGL canvas every effect draws on: a browser allows a page only a few. Undefined where there is none. */
export function getStage() {
  stage ??= makeStage() ?? 'none';
  return stage === 'none' ? undefined : stage;
}

function makeStage() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
  if (!gl || (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))) {
    return undefined;
  }
  gl.bindVertexArray(gl.createVertexArray());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  canvas.addEventListener('webglcontextlost', () => {
    stage = 'none'; // The real images take over again.
  });

  const shader = (type, source) => {
    const made = gl.createShader(type);
    gl.shaderSource(made, source);
    gl.compileShader(made);
    return made;
  };

  /** A program that fills its target. `fragment` gets `uv` and writes `color`. */
  const program = (fragment) => {
    const made = gl.createProgram();
    gl.attachShader(made, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(made, shader(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\nin vec2 uv;\nout vec4 color;\n${fragment}`));
    gl.linkProgram(made);
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(`Shader: ${gl.getProgramInfoLog(made)}`);
    }
    const places = new Map();
    const place = (name) => {
      if (!places.has(name)) {
        places.set(name, gl.getUniformLocation(made, name));
      }
      return places.get(name);
    };
    /** Uniforms are numbers, lists of two to four, or textures. No `target` draws on the canvas. */
    return (uniforms, target) => {
      gl.useProgram(made);
      let unit = 0;
      for (const [name, value] of Object.entries(uniforms)) {
        if (value instanceof WebGLTexture) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, value);
          gl.uniform1i(place(name), unit);
          unit += 1;
        } else if (Array.isArray(value)) {
          gl[`uniform${value.length}fv`](place(name), value);
        } else {
          gl.uniform1f(place(name), value);
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
      gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };

  const texture = (wrap) => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return made;
  };

  /** A texture shaders can write numbers to, to be read in the next step. */
  const buffer = (width, height) => {
    const made = texture(gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { texture: made, frame, width, height };
  };

  const free = ({ texture: made, frame }) => {
    gl.deleteTexture(made);
    gl.deleteFramebuffer(frame);
  };

  const size = (width, height) => {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
  };
  return { canvas, gl, program, texture, buffer, free, size };
}

// Which layer lies on an image now: two effects on one image take turns, as one canvas would hide the other.
const shownOn = new WeakMap();

/** An image, and the canvas that lies on it while an effect plays. One that is `first` takes the place of another effect. */
export class ImageLayer {
  constructor(image) {
    this.image = image;
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.style.cssText =
      'position:absolute;margin:0;max-width:none;max-height:none;pointer-events:none;transition:none;animation:none;border:0 solid transparent';
    this.shown = false;
    this.first = false;
  }

  /** The image as the page shows it, cut the way `object-fit` cuts it, in a texture. False when it cannot be read. */
  async load() {
    const { gl, texture } = getStage();
    const { image } = this;
    const pixels = await readable(image);
    const style = getComputedStyle(image);
    const side = (...names) => names.reduce((sum, name) => sum + parseFloat(style[name]), 0);
    const width = image.offsetWidth - side('paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth');
    const height = image.offsetHeight - side('paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth');
    if (pixels === undefined || getStage() === undefined || !(width >= 1) || !(height >= 1)) {
      return false;
    }
    const density = Math.min(devicePixelRatio, 2); // Sharper than this is not seen while it moves.
    const drawing = document.createElement('canvas');
    drawing.width = Math.round(width * density);
    drawing.height = Math.round(height * density);
    const box = fitted(pixels, style, width, height);
    drawing.getContext('2d').drawImage(pixels, ...box.map((value) => value * density));
    this.texture ??= texture(gl.MIRRORED_REPEAT);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawing);
    } catch {
      return false; // From a site that does not share it.
    }
    this.width = drawing.width;
    this.height = drawing.height;
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.key = this.look();
    return true;
  }

  look() {
    const { image } = this;
    return [image.currentSrc, image.offsetWidth, image.offsetHeight].join(' ');
  }

  /** Whether the image is another one, or another size, than what was loaded. */
  get stale() {
    return this.key !== this.look();
  }

  show() {
    const { canvas, image } = this;
    if (!this.shown) {
      const other = shownOn.get(image);
      if (other !== undefined) {
        if (!this.first) {
          return;
        }
        other.hide();
      }
      shownOn.set(image, this);
      this.shown = true;
      this.mask = image.style.maskImage;
      image.after(canvas);
      // Hidden to the eye alone: it still has its place, its alternative text and the pointer.
      image.style.maskImage = 'linear-gradient(transparent, transparent)';
    }
    const style = getComputedStyle(image);
    for (const name of COPIED) {
      canvas.style[name] = style[name];
    }
    canvas.style.width = style.width;
    canvas.style.height = style.height;
    canvas.style.left = `${image.offsetLeft}px`;
    canvas.style.top = `${image.offsetTop}px`;
  }

  hide() {
    if (this.shown) {
      this.shown = false;
      shownOn.delete(this.image);
      this.canvas.remove();
      this.image.style.maskImage = this.mask;
    }
  }

  /** Puts what was drawn on the stage on the image. */
  paint() {
    const pencil = this.canvas.getContext('2d');
    pencil.clearRect(0, 0, this.width, this.height);
    pencil.drawImage(getStage().canvas, 0, 0);
    this.show();
  }
}

// WebGL refuses an image of another site unless it was asked for with CORS, so it is asked for again that way.
async function readable(image) {
  try {
    await image.decode();
    const source = image.currentSrc || image.src;
    if (image.crossOrigin !== null || /^(data|blob):/.test(source) || new URL(source, location.href).origin === location.origin) {
      return image;
    }
    const copy = new Image();
    copy.crossOrigin = 'anonymous';
    copy.src = source;
    await copy.decode();
    return copy;
  } catch {
    return undefined;
  }
}

// Where the whole image goes in its box: x, y, width and height.
function fitted(pixels, style, width, height) {
  const ratio = pixels.naturalWidth / pixels.naturalHeight || width / height;
  const fit = style.objectFit;
  let drawn = [width, height];
  if (fit !== 'fill') {
    const covers = fit === 'cover';
    drawn = covers === width / height > ratio ? [width, width / ratio] : [height * ratio, height];
    if (fit === 'none' || (fit === 'scale-down' && pixels.naturalWidth < drawn[0])) {
      drawn = [pixels.naturalWidth, pixels.naturalHeight];
    }
  }
  const free = [width - drawn[0], height - drawn[1]];
  const place = style.objectPosition.split(' ').map((part, index) => (part.endsWith('%') ? (free[index] * parseFloat(part)) / 100 : parseFloat(part) || 0));
  return [place[0], place[1] ?? 0, ...drawn];
}
