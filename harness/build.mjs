import { build } from 'esbuild';
import fs from 'node:fs';
import zlib from 'node:zlib';

const common = { bundle: true, sourcemap: true, logLevel: 'info', target: 'es2023' };
fs.rmSync('dist', { recursive: true, force: true });

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
/** Tests build with their own file, so they never reach the real channel. */
const release = JSON.parse(fs.readFileSync(process.env.RELEASE_CONFIG ?? 'release.json', 'utf8'));
const fixed = { APP_VERSION: JSON.stringify(process.env.RELEASE_VERSION ?? version), RELEASE: JSON.stringify(release) };
const letters = JSON.parse(fs.readFileSync('src/shared/logo.json', 'utf8'));
/** The CCXT mark, drawn here from its 9 by 9 grid so the repository holds no binary files. `margin` leaves room around it, as macOS app icons do. */
function icon(size, square, ink, margin = 0, rounded = false) {
  const side = size - 2 * margin;
  const round = rounded ? side * 0.2 : 0;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      const [px, py] = [x + 0.5 - margin, y + 0.5 - margin];
      const over = (v) => Math.max(0, Math.abs(v - side / 2) - (side / 2 - round));
      const inside = px >= 0 && py >= 0 && px < side && py < side && over(px) ** 2 + over(py) ** 2 <= round ** 2 + (round ? 0 : 1);
      // With round corners the letters move in a little, so that the corners stay clear of them.
      const k = round ? 0.8 : 1;
      const [u, v] = [px, py].map((p) => ((p / side - 0.5) / k + 0.5) * 9);
      const letter = letters.some(([a, b, w, h]) => u >= a && u < a + w && v >= b && v < b + h);
      row.push(...(!inside ? [0, 0, 0, 0] : letter ? ink : square));
    }
    rows.push(Buffer.from(row));
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

await Promise.all([
  build({ ...common, entryPoints: { engine: 'src/engine/index.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' }, platform: 'node', format: 'esm', packages: 'external', define: fixed }),
  build({ ...common, entryPoints: { main: 'src/main/main.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' }, platform: 'node', format: 'esm', external: ['electron', 'undici'], define: fixed }),
  build({ ...common, entryPoints: { preload: 'src/main/preload.ts' }, outdir: 'dist', outExtension: { '.js': '.cjs' }, platform: 'node', format: 'cjs', external: ['electron'], sourcemap: false }),
  build({ ...common, entryPoints: { app: 'src/ui/main.tsx' }, outdir: 'dist/ui', platform: 'browser', format: 'esm', jsx: 'automatic', minify: true, loader: { '.woff2': 'file', '.woff': 'empty', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"', ...fixed } }),
]);
fs.copyFileSync('src/ui/index.html', 'dist/ui/index.html');
const [black, white, clear] = [[0, 0, 0, 255], [255, 255, 255, 255], [0, 0, 0, 0]];
fs.writeFileSync('dist/tray.png', icon(36, white, black));
fs.writeFileSync('dist/tray-mac.png', icon(36, black, clear, 4.5)); // macOS colors it to suit the menu bar
fs.mkdirSync('dist/icons', { recursive: true });
fs.writeFileSync('dist/icons/icon.png', icon(1024, black, white, 100, true));
