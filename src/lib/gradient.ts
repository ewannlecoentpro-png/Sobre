/**
 * Fond animé : champ de turbulence WebGL2 (même moteur que le fond de trybarkan.com),
 * coloré avec la palette de Sobre. Le dégradé CSS de .bg reste en dessous comme repli
 * (pas de WebGL2, rendu logiciel, mouvement réduit, machine trop lente).
 */

type RGB = [number, number, number];

/** Palettes Sobre : fond, puis les lumières (rose, orange, abricot, violet). */
const PALETTES: Record<"dark" | "light", RGB[]> = {
  dark: [
    [24, 10, 21], // #180a15
    [179, 48, 110], // #b3306e
    [229, 90, 43], // #e55a2b
    [226, 127, 72], // #e27f48
    [132, 39, 140], // #84278c
  ],
  light: [
    [251, 241, 236], // #fbf1ec
    [237, 163, 195], // #eda3c3
    [246, 163, 127], // #f6a37f
    [247, 189, 150], // #f7bd96
    [210, 168, 230], // #d2a8e6
  ],
};
/** Le jour, un peu moins de contraste pour garder des lumières douces. */
const EXPOSURE = { dark: 1.1, light: 1.0 };

const PARAMS: Record<string, number> = {
  u_seed: 572,
  u_speed: 0.075,
  u_scale: 0.42,
  u_turbAmp: 0.6,
  u_turbFreq: 0.1,
  u_turbIter: 8,
  u_waveFreq: 3.8,
  u_distBias: 0,
  u_dither: 0.05,
  u_contrast: 1.1,
  u_saturation: 1,
};

/** Largeur maximale du rendu : le champ est flou, inutile de le calculer en pleine définition. */
const MAX_WIDTH = 1280;
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen|warp/i;

const VERT = `#version 300 es
precision highp float;
in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

#define NUM_COLORS 8
uniform vec4 u_colors[NUM_COLORS];
uniform int u_colors_length;
uniform float u_seed, u_speed, u_scale, u_turbAmp, u_turbFreq, u_turbIter, u_waveFreq;
uniform float u_distBias, u_dither, u_exposure, u_contrast, u_saturation;
uniform float u_time;
uniform vec2 u_resolution;

const float GOLDEN_ANGLE = 2.3999632;
const float TAU = 6.28318530;

uvec3 hash3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 seedRandom(float s) {
  uvec3 u = hash3(uvec3(floatBitsToUint(s), floatBitsToUint(s * 1.5 + 7.31), floatBitsToUint(s * 2.7 + 13.37)));
  return vec3(u) / float(0xFFFFFFFFu);
}

vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toSrgb(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(0.4545)); }

vec3 linearToOklab(vec3 c) {
  float l = pow(max(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 0.0), 1.0 / 3.0);
  float m = pow(max(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 0.0), 1.0 / 3.0);
  float s = pow(max(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 0.0), 1.0 / 3.0);
  return vec3(
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
}
vec3 oklabToLinear(vec3 c) {
  float l = c.x + 0.3963377774 * c.y + 0.2158037573 * c.z;
  float m = c.x - 0.1055613458 * c.y - 0.0638541728 * c.z;
  float s = c.x - 0.0894841775 * c.y - 1.2914855480 * c.z;
  l = l * l * l; m = m * m * m; s = s * s * s;
  return vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s);
}
vec3 mixLch(vec3 a, vec3 b, float t) {
  vec3 p = vec3(a.x, length(a.yz), atan(a.z, a.y));
  vec3 q = vec3(b.x, length(b.yz), atan(b.z, b.y));
  if (p.y < 0.05) p.z = q.z;
  if (q.y < 0.05) q.z = p.z;
  float dh = q.z - p.z;
  if (dh > 3.14159265) dh -= TAU;
  if (dh < -3.14159265) dh += TAU;
  vec3 r = vec3(mix(p.x, q.x, t), mix(p.y, q.y, t), p.z + dh * t);
  return vec3(r.x, r.y * cos(r.z), r.y * sin(r.z));
}
vec3 palette(float t, int count) {
  float seg = 1.0 / float(count - 1);
  t = clamp(t, 0.0, 1.0);
  int i = min(int(floor(t / seg)), count - 2);
  float lt = clamp((t - float(i) * seg) / seg, 0.0, 1.0);
  vec3 a = linearToOklab(toLinear(u_colors[i].rgb));
  vec3 b = linearToOklab(toLinear(u_colors[i + 1].rgb));
  return oklabToLinear(mixLch(a, b, lt));
}
float IGN(vec2 uv) { return fract(52.9829189 * fract(dot(uv, vec2(0.06711056, 0.00583715)))); }

vec3 softGamutMap(vec3 c) {
  float hi = max(c.r, max(c.g, c.b));
  float lo = min(c.r, min(c.g, c.b));
  if (lo >= 0.0 && hi <= 1.0) return c;
  vec3 lab = linearToOklab(max(c, 0.0));
  float L = clamp(lab.x, 0.0, 1.0);
  float C = length(lab.yz);
  float h = atan(lab.z, lab.y);
  float maxC = 0.4 * (1.0 - pow(abs(2.0 * L - 1.0), 2.0));
  if (C > maxC * 0.7) {
    float knee = maxC * 0.7;
    C = knee + (maxC - knee) * tanh((C - knee) / (maxC - knee + 0.001));
  }
  return clamp(oklabToLinear(vec3(L, C * cos(h), C * sin(h))), 0.0, 1.0);
}
vec3 contrastSaturation(vec3 c, float contrast, float saturation) {
  vec3 lab = linearToOklab(c);
  float C = length(lab.yz) * saturation;
  float h = atan(lab.z, lab.y);
  lab.x = clamp((lab.x - 0.5) * contrast + 0.5, 0.0, 1.0);
  return oklabToLinear(vec3(lab.x, C * cos(h), C * sin(h)));
}

void main() {
  vec2 fragCoord = v_uv * u_resolution;
  vec2 r = u_resolution;
  vec2 p = (fragCoord * 2.0 - r) / r.y;
  float t = u_time * 0.3;

  vec3 so = seedRandom(u_seed);
  vec3 so2 = seedRandom(u_seed + 100.0);
  float ang = u_seed * GOLDEN_ANGLE;
  vec2 sp = (so2.xy - 0.5) * TAU;
  p = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;

  float total = 0.0, weightSum = 0.0;
  int iters = int(u_turbIter);
  float freq = 1.0 / max(u_turbFreq, 0.01);
  for (float i = 0.0; i < 4.0; i++) {
    float eph = i / 4.0;
    vec2 q = p * u_scale;
    float a = sp.x, d = sp.y;
    for (int j = 2; j < 13; j++) {
      if (j >= iters) break;
      float fj = float(j);
      float t1 = t * u_speed;
      q += u_turbAmp * sin(q.yx / freq * fj + t1 + vec2(a, d) + so.xy * fj) / fj;
      a += cos(fj + d * 1.2 + q.x * 2.0 - t1 + so2.z);
      d += sin(fj * q.y + a + so.z + t1 + so2.y);
    }
    float v = 0.5 + 0.5 * sin(length(q.yx + vec2(a, d) * 0.2) * u_waveFreq + i * i + so.x);
    float w = smoothstep(0.0, 0.5, eph) * smoothstep(1.0, 0.5, eph);
    total += v * w;
    weightSum += w;
  }

  float val = clamp((total / weightSum - 0.3) / 0.4, 0.0, 1.0);
  val = pow(val, exp(-u_distBias));
  val = clamp(val + (IGN(floor(fragCoord)) - 0.5) * u_dither, 0.0, 1.0);

  vec3 col = palette(val, u_colors_length) * u_exposure;
  col = contrastSaturation(col, u_contrast, u_saturation);
  fragColor = vec4(toSrgb(softGamutMap(col)), 1.0);
}`;

export interface GradientHandle {
  setTheme: (theme: "dark" | "light") => void;
  destroy: () => void;
}

const NOOP: GradientHandle = { setTheme: () => {}, destroy: () => {} };

/** Monte le fond animé dans `host`. */
export function mountGradient(host: HTMLElement, initialTheme: "dark" | "light"): GradientHandle {
  const canvas = document.createElement("canvas");
  canvas.className = "bg-canvas";
  canvas.setAttribute("aria-hidden", "true");

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "low-power" });
  } catch {
    gl = null;
  }
  if (!gl) return NOOP;
  const ctx = gl;

  const loseContext = () => ctx.getExtension("WEBGL_lose_context")?.loseContext();
  try {
    const info = ctx.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(ctx.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : ctx.RENDERER) || "");
    if (SOFTWARE.test(renderer)) {
      loseContext();
      return NOOP;
    }
  } catch {
    /* on tente quand même */
  }

  const compile = (type: number, src: string) => {
    const sh = ctx.createShader(type)!;
    ctx.shaderSource(sh, src);
    ctx.compileShader(sh);
    if (!ctx.getShaderParameter(sh, ctx.COMPILE_STATUS)) {
      console.error(ctx.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  };
  const vs = compile(ctx.VERTEX_SHADER, VERT);
  const fs = compile(ctx.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    loseContext();
    return NOOP;
  }
  const prog = ctx.createProgram()!;
  ctx.attachShader(prog, vs);
  ctx.attachShader(prog, fs);
  ctx.linkProgram(prog);
  if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
    loseContext();
    return NOOP;
  }
  ctx.useProgram(prog);

  const buf = ctx.createBuffer();
  ctx.bindBuffer(ctx.ARRAY_BUFFER, buf);
  ctx.bufferData(ctx.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), ctx.STATIC_DRAW);
  const pos = ctx.getAttribLocation(prog, "a_position");
  ctx.enableVertexAttribArray(pos);
  ctx.vertexAttribPointer(pos, 2, ctx.FLOAT, false, 0, 0);

  const u = (name: string) => ctx.getUniformLocation(prog, name);
  for (const [k, v] of Object.entries(PARAMS)) ctx.uniform1f(u(k), v);
  const setTheme = (theme: "dark" | "light") => {
    const pal = PALETTES[theme];
    const colors = new Float32Array(32);
    pal.forEach((c, i) => colors.set([c[0] / 255, c[1] / 255, c[2] / 255, 1], i * 4));
    ctx.useProgram(prog);
    ctx.uniform4fv(u("u_colors"), colors);
    ctx.uniform1i(u("u_colors_length"), pal.length);
    ctx.uniform1f(u("u_exposure"), EXPOSURE[theme]);
  };
  setTheme(initialTheme);
  const uTime = u("u_time");
  const uRes = u("u_resolution");

  host.appendChild(canvas);

  const resize = () => {
    const w = host.offsetWidth;
    const h = host.offsetHeight;
    if (!w || !h) return;
    const scale = Math.min(1, MAX_WIDTH / w);
    const cw = Math.round(w * scale);
    const ch = Math.round(h * scale);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
      ctx.viewport(0, 0, cw, ch);
    }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const start = performance.now();
  let last = start;
  let frame = 0;
  let running = false;
  let shown = false;
  let dead = false;
  const samples: number[] = [];

  const stop = () => {
    running = false;
    cancelAnimationFrame(frame);
  };
  const destroy = () => {
    if (dead) return;
    dead = true;
    stop();
    ro.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    host.classList.remove("live");
    canvas.style.opacity = "0";
    setTimeout(() => {
      loseContext();
      canvas.remove();
    }, 250);
  };

  /** Abandonne le WebGL si la médiane des images dépasse 100 ms (machine trop lente). */
  const watch = (now: number, dt: number) => {
    if (now - start < 1000 || dt > 1) return;
    samples.push(dt * 1000);
    if (samples.length < 20) return;
    const sorted = [...samples].sort((a, b) => a - b);
    if (sorted[sorted.length >> 1] > 100) destroy();
    samples.length = 0;
  };

  const draw = (now: number) => {
    if (!running || dead) return;
    const dt = (now - last) / 1000;
    last = now;
    ctx.uniform1f(uTime, 105 + (now - start) / 1000);
    ctx.uniform2f(uRes, canvas.width, canvas.height);
    ctx.drawArrays(ctx.TRIANGLES, 0, 6);
    if (!shown) {
      shown = true;
      requestAnimationFrame(() => {
        if (dead) return;
        canvas.style.opacity = "1";
        host.classList.add("live");
      });
    }
    watch(now, dt);
    frame = requestAnimationFrame(draw);
  };
  const play = () => {
    if (running || dead) return;
    running = true;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  };
  const onVisibility = () => (document.hidden ? stop() : play());
  document.addEventListener("visibilitychange", onVisibility);
  if (!document.hidden) play();

  return { setTheme, destroy };
}
