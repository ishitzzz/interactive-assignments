import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'https://ia-demo-host.onrender.com/a/217d629a';
const browser = await puppeteer.launch({ executablePath: '/opt/google/chrome/chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)));
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise((r) => setTimeout(r, 4000));
// open the whiteboard panel the way a student does
const opened = await page.evaluate(() => {
  const b = document.querySelector('[data-p="wb"], [data-p="board"], #wbo');
  if (b) { b.click(); return 'clicked ' + b.getAttribute('data-p'); }
  return 'no whiteboard button';
});
await new Promise((r) => setTimeout(r, 2500));
const boardText = await page.evaluate(() => { const el = document.getElementById('board'); return el ? el.innerText.replace(/\s+/g, ' ').slice(0, 160) : 'no board el'; });
const hasUndef = await page.evaluate(() => /undefined/.test(document.body.innerText));
const strings = await page.evaluate(() => ({ copy: (document.getElementById('ppi') || {}).textContent || '', chal: (document.querySelector('[data-p="chat"] span') || {}).textContent || '' }));
console.log('open', opened);
console.log('board', JSON.stringify(boardText));
console.log('undefined_on_page', hasUndef);
console.log('labels', JSON.stringify(strings));
console.log('errors', JSON.stringify(errs.slice(0, 3)));
await page.screenshot({ path: '/tmp/shots/live-154-390.png', fullPage: false });
await browser.close();
