// Builds the static prototype into site/.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';

const SRC = 'src', OUT = 'site';
const TITLES = {
  'V3-1-Create': '모임 만들기', 'V3-2-Board-Anchor': '라이브 보드', 'V3-7-AddSheet': '후보 추가 시트',
  'V3-9-Board-Added': '후보 추가 직후 보드', 'V3-5-Detail': '후보 자세히 · 반응', 'V3-6-Quorum': '예약 제안',
  'V3-10-Status': '예약 진행 상황', 'V3-11-ManualSync': '바뀐 내용 반영', 'V3-12-Ticket': '확정 티켓',
};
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
  const name = TITLES[f.replace('.dc.html', '')];
  if (name) s = s.replace(/<title>[^<]*<\/title>/, `<title>${name} · 여럿이 식당 정하고 예약하기</title>`);
  writeFileSync(`${OUT}/${f}`, s);
}
console.log('built', readdirSync(OUT));
