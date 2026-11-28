import puppeteer from 'puppeteer-core';
const url = process.argv[2];
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'], defaultViewport: { width: 1280, height: 640 } });
const p = await b.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
await p.goto(url, { waitUntil: 'load' });
await new Promise(r => setTimeout(r, 1500));
const ok = await p.evaluate(() => !!window.__hz && !!document.querySelector('.lcard'));
console.log('loaded game:', ok);
if (ok) {
  await p.evaluate(() => window.__hz.startLevel('level3'));
  await new Promise(r => setTimeout(r, 1200));
  await p.click('#blueprint [data-close]');
  await new Promise(r => setTimeout(r, 800));
  console.log('status:', await p.evaluate(() => window.__hz.game.status));
  if (process.argv[3]) await p.screenshot({ path: process.argv[3] });
}
console.log('errors:', errs.slice(0, 3));
await b.close();
