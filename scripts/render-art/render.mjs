// Renders the 3D pictures in public/images/art from scene.glsl, with the installed Chrome:
//   node scripts/render-art/render.mjs [name ...]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const OUT = new URL('../../public/images/art/', import.meta.url);
const SIZES = [640, 320];
// yaw turns the camera, aim centres the picture, focal is the lens: larger is closer.
const PICTURES = {
  'hen-layer': { obj: 0, yaw: 0.42, aim: [0.05, 0.0], focal: 5.1 },
  'hen-broiler': { obj: 1, yaw: 0.42, aim: [0.0, 0.04], focal: 5.2 },
  'hen-desi': { obj: 2, yaw: 0.42, aim: [-0.3, 0.04], focal: 4.5 },
  shed: { obj: 3, yaw: 0.62, aim: [-0.08, -0.12], focal: 4.15 },
  feed: { obj: 4, yaw: 0.35, aim: [0.16, -0.32], focal: 5.6 },
  water: { obj: 5, yaw: 0.3, aim: [0, -0.1], focal: 6.0 },
  climate: { obj: 6, yaw: 0.2, aim: [0.05, 0.1], focal: 5.7, floor: 0 },
  manure: { obj: 7, yaw: 0.25, aim: [0, -0.3], focal: 5.6 },
  money: { obj: 8, yaw: 0.2, aim: [0.05, -0.5], focal: 6.0 },
  report: { obj: 9, yaw: -0.25, aim: [0.05, 0], focal: 6.0, floor: 0 },
  eggs: { obj: 10, yaw: 0.45, aim: [0, -0.72], focal: 5.1 },
};
// The guide, two people: a picture for each shape of the mouth, and one with the eyes shut.
for (const [person, obj] of [['asha', 11], ['ravi', 12]]) {
  for (const [face, mouth, blink] of [['rest', 0, 0], ['small', 1, 0], ['open', 2, 0], ['round', 3, 0], ['blink', 0, 1]]) {
    PICTURES[`guide-${person}-${face}`] = { obj, yaw: person === 'asha' ? -0.16 : 0.16, aim: [0, person === 'asha' ? 0.06 : 0.17], focal: person === 'asha' ? 6.3 : 5.9, floor: 0, pitch: 0.04, mouth, blink, sizes: [320] };
  }
}

const wanted = process.argv.slice(2);
const source = readFileSync(new URL('scene.glsl', import.meta.url), 'utf8');
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] });
const page = await browser.newPage();
for (const [name, { obj, yaw, aim, focal, floor = 1, pitch = 0.2, mouth = 0, blink = 0, sizes = SIZES }] of Object.entries(PICTURES)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const defines = `#define OBJ ${obj}\n#define YAW ${yaw.toFixed(3)}\n#define AIMX ${aim[0].toFixed(3)}\n#define AIMY ${aim[1].toFixed(3)}\n#define FOCAL ${focal.toFixed(3)}\n#define FLOOR ${floor}\n#define PITCH ${pitch.toFixed(3)}\n#define MOUTH ${mouth}\n#define BLINK ${blink}\n`;
  const files = await page.evaluate(
    async ({ fragment, sizes }) => {
      const N = 1920; // three samples a pixel each way at the largest size
      const canvas = Object.assign(document.createElement('canvas'), { width: N, height: N });
      const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: true });
      const compile = (type, text) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, text);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}'));
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
      gl.linkProgram(program);
      gl.useProgram(program);
      gl.uniform2f(gl.getUniformLocation(program, 'size'), N, N);
      gl.viewport(0, 0, N, N);
      gl.enable(gl.SCISSOR_TEST);
      // Small tiles, so the graphics driver never waits long enough to give up.
      const tile = 160;
      for (let y = 0; y < N; y += tile) {
        for (let x = 0; x < N; x += tile) {
          gl.scissor(x, y, tile, tile);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.finish();
      }
      const out = [];
      for (const size of sizes) {
        const small = Object.assign(document.createElement('canvas'), { width: size, height: size });
        const ctx = small.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(canvas, 0, 0, size, size);
        out.push([size, small.toDataURL('image/webp', 0.86).split(',')[1]]);
      }
      return out;
    },
    { fragment: source.replace('#version 300 es\n', `#version 300 es\n${defines}`), sizes }
  );
  for (const [size, data] of files) writeFileSync(new URL(`${name}-${size}.webp`, OUT), Buffer.from(data, 'base64'));
  console.log(name, files.map(([size, data]) => `${size}: ${Math.round((data.length * 0.75) / 1024)} KB`).join(', '));
}
await browser.close();
