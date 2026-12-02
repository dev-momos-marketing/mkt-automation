const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const fs = require('fs');
  fs.mkdirSync('out', {recursive: true});
  for (const f of fs.readdirSync('.').filter(f => f.endsWith('.html'))) {
    const p = await b.newPage({ viewport: { width: 1200, height: 400 }, deviceScaleFactor: 1 });
    await p.goto('file://' + process.cwd() + '/' + f, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    const box = await p.evaluate(() => ({ w: document.body.offsetWidth, h: document.body.offsetHeight }));
    await p.screenshot({ path: 'out/' + f.replace('.html', '.png'), clip: { x: 0, y: 0, width: box.w, height: box.h }, omitBackground: f.startsWith('av_') });
    await p.close();
  }
  await b.close();
})();
