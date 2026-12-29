import { build } from 'esbuild';
import fs from 'node:fs';
import zlib from 'node:zlib';

const common = { bundle: true, sourcemap: true, logLevel: 'info', target: 'es2023' };
fs.rmSync('dist', { recursive: true, force: true });

/** The tray icon is drawn here so the repository holds no binary files: two crossing lines, buy and sell. */
function icon(size, solid) {
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      const inX = u > 0.14 && u < 0.86;
      const a = inX && Math.abs(v - (0.78 - 0.56 * u)) < 0.075;
      const b = inX && Math.abs(v - (0.22 + 0.56 * u)) < 0.075;
      const corner = Math.max(0, Math.abs(u - 0.5) - 0.3) ** 2 + Math.max(0, Math.abs(v - 0.5) - 0.3) ** 2 < 0.04;
      row.push(...(a ? [232, 176, 75, 255] : b ? [69, 184, 160, 255] : solid && corner ? [16, 21, 27, 255] : [0, 0, 0, 0]));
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
  build({ ...common, entryPoints: { engine: 'src/engine/index.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' }, platform: 'node', format: 'esm', packages: 'external' }),
  build({ ...common, entryPoints: { main: 'src/main/main.ts' }, outdir: 'dist', outExtension: { '.js': '.mjs' }, platform: 'node', format: 'esm', external: ['electron'] }),
  build({ ...common, entryPoints: { preload: 'src/main/preload.ts' }, outdir: 'dist', outExtension: { '.js': '.cjs' }, platform: 'node', format: 'cjs', external: ['electron'], sourcemap: false }),
  build({ ...common, entryPoints: { app: 'src/ui/main.tsx' }, outdir: 'dist/ui', platform: 'browser', format: 'esm', jsx: 'automatic', minify: true, loader: { '.woff2': 'file', '.woff': 'empty', '.png': 'dataurl', '.svg': 'dataurl' }, define: { 'process.env.NODE_ENV': '"production"' } }),
]);
fs.copyFileSync('src/ui/index.html', 'dist/ui/index.html');
fs.writeFileSync('dist/tray.png', icon(32, false));
fs.mkdirSync('dist/icons', { recursive: true });
fs.writeFileSync('dist/icons/icon.png', icon(512, true));
