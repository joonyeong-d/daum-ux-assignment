// Loads every screen in headless Chrome, collects errors, screenshots, and walks the main CTA flow.
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const ROOT = 'site';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(ROOT, p);
  if (!existsSync(f)) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream' });
  res.end(readFileSync(f));
}).listen(4173);
const BASE = 'http://localhost:4173/';
mkdirSync('shots', { recursive: true });

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(`[pageerror ${page.url()}] ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g/.test(m.text())) errors.push(`[console ${page.url()}] ${m.text()}`); });
// fonts may be unreachable from the sandbox; do not wait on them
await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());

const screens = ['V3-1-Create', 'V3-2-Board-Anchor', 'V3-5-Detail', 'V3-6-Quorum', 'V3-7-AddSheet', 'V3-9-Board-Added', 'V3-10-Status', 'V3-11-ManualSync', 'V3-12-Ticket'];
for (const s of screens) {
  await page.goto(BASE + s + '.dc.html');
  await page.waitForSelector('#dc-root > *', { timeout: 5000 }).catch(() => errors.push(`[empty] ${s}`));
  const raw = await page.evaluate(() => document.body.innerText.includes('{{'));
  if (raw) errors.push(`[unrendered hole] ${s}`);
  await page.screenshot({ path: `shots/${s}.png` });
}

// Walk the flow by CTA text
const log = [];
const step = async (label, fn) => { try { await fn(); log.push('ok   ' + label + ' -> ' + page.url().split('/').pop()); } catch (e) { log.push('FAIL ' + label + ': ' + e.message.split('\n')[0]); } };
await page.goto(BASE + 'V3-1-Create.dc.html');
await step('V3-1 focus on start', async () => { const st = await page.$eval('#v3-from', (el) => el.closest('.field').getAttribute('style')); if (!/var\(--ink\)/.test(st)) throw new Error('not focused style: ' + st); });
await step('V3-1 pick 주차 필요해요', () => page.getByRole('radio', { name: '필요해요' }).click());
await step('V3-1 focus released', async () => { const st = await page.$eval('#v3-from', (el) => el.closest('.field').getAttribute('style')); if (/box-shadow/.test(st)) throw new Error('still focused'); });
await step('V3-1 pick 없어요', () => page.getByRole('button', { name: '없어요', exact: true }).click());
await step('V3-1 open 맞춤 추천받기', () => page.getByRole('button', { name: /맞춤 추천받기/ }).click());
await page.screenshot({ path: 'shots/V3-1-filled.png' });
await step('V3-1 모임 만들기', async () => { await page.getByRole('link', { name: '모임 만들기' }).click(); await page.waitForURL(/V3-2/); });
await step('V3-2 맞춤 추천받기 sheet', async () => { await page.getByRole('button', { name: '맞춤 추천받기' }).click(); await page.getByRole('dialog').waitFor(); });
await step('V3-2 pick 한식 + apply', async () => { await page.getByRole('dialog').getByRole('button', { name: '한식' }).click(); await page.getByRole('button', { name: /맞춤 조건 1개로 다시 추천받기/ }).click(); await page.getByText('맞춤 조건 1개 반영').waitFor(); });
await step('V3-2 copy link toast', async () => { await page.getByRole('button', { name: '모임 링크 복사' }).click(); await page.getByText('모임 링크를 복사했어요').waitFor(); });
await page.screenshot({ path: 'shots/V3-2-after.png' });
await step('V3-2 가고 싶어요 -> 현재 1위', async () => { await page.getByRole('button', { name: /가고 싶어요/ }).first().click(); await page.getByText('현재 1위').first().waitFor(); });
await step('V3-2 + 후보 더 추가하기', async () => { await page.getByRole('link', { name: '+ 후보 더 추가하기' }).click(); await page.waitForURL(/V3-7/); });
await page.screenshot({ path: 'shots/V3-7-open.png' });
const ctas7 = await page.$$eval('a[href], button', (els) => els.map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim() + ' => ' + (e.getAttribute('href') || '')).filter(Boolean));
log.push('V3-7 controls: ' + ctas7.join(' | '));
await page.goto(BASE + 'V3-9-Board-Added.dc.html');
await step('V3-9 1위로 예약 제안하기', async () => { await page.getByRole('link', { name: '1위로 예약 제안하기' }).click(); await page.waitForURL(/V3-6/); });
await step('V3-6 지금 바로 예약하기', async () => { await page.getByRole('link', { name: '지금 바로 예약하기' }).click(); await page.waitForURL(/V3-10/); });
await step('V3-10 가게에 연락하기 sheet', async () => { await page.getByRole('button', { name: '가게에 연락하기' }).click(); await page.getByRole('dialog').waitFor(); });
await page.screenshot({ path: 'shots/V3-10-contact.png' });
await page.goto(BASE + 'V3-10-Status.dc.html?state=' + encodeURIComponent('가게가 바꿔서 확정 (시스템 연동)'));
await step('V3-10 확정 티켓 보기', async () => { await page.getByRole('link', { name: '확정 티켓 보기' }).click(); await page.waitForURL(/V3-12/); });

// index frame
const desk = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await desk.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
desk.on('pageerror', (e) => errors.push('[index] ' + e.message));
await desk.goto(BASE);
await desk.waitForTimeout(800);
await desk.screenshot({ path: 'shots/index.png' });

console.log(log.join('\n'));
console.log('\nERRORS:\n' + (errors.join('\n') || 'none'));
await browser.close(); server.close();
