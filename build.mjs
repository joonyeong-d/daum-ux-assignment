// Builds the static prototype into site/.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

const SRC = 'src', OUT = 'site';
mkdirSync(OUT, { recursive: true });

await build({
  entryPoints: ['runtime/dc.js'], bundle: true, minify: true, format: 'iife',
  target: ['es2019'], outfile: `${OUT}/dc.js`, logLevel: 'warning',
});

const HEAD_EXTRA = [
  '<meta name="viewport" content="width=390, initial-scale=1, viewport-fit=cover">',
  '<style>x-dc{display:none}html,body{margin:0;background:#F5F6F8}#dc-root{width:390px;margin:0 auto}</style>',
].join('\n');

for (const f of readdirSync(SRC).filter((n) => n.endsWith('.dc.html'))) {
  let s = readFileSync(`${SRC}/${f}`, 'utf8');
  const tag = '<script src="./support.js"></script>';
  if (!s.includes(tag)) throw new Error(`${f}: runtime tag missing`);
  s = s.replace(tag, `${HEAD_EXTRA}\n<script src="./dc.js"></script>`);
  writeFileSync(`${OUT}/${f}`, s);
}
console.log('built', readdirSync(OUT));
