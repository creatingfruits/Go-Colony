// Uso: node scripts/screenshot.mjs [saida.png]  (requer `npm run build` e `vite preview` na porta 4173)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const out = process.argv[2] ?? 'shots/game.png';
const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 915, height: 412 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
});
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:4173/?debug=1');
await page.waitForTimeout(500);
await page.evaluate(() => window.__colony.advance(400));
await page.waitForTimeout(500);
await page.screenshot({ path: out });
await browser.close();
if (errors.length) {
  console.error('ERROS:', errors);
  process.exit(1);
}
console.log('ok', out);
