// usage: node render.cjs <slug>:<tool>[:<industry>] ...
const { chromium } = require('playwright'); const { execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path')
const dir = __dirname
;(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 628 }, deviceScaleFactor: 2 })
  for (const spec of process.argv.slice(2)) {
    const [slug, tool, industry = ''] = spec.split(':')
    execFileSync('python3', ['-I', path.join(dir, 'build.py'), tool, slug, industry])
    const html = path.join(dir, `.page-${slug}.html`)
    await p.goto('file://' + html); await p.waitForTimeout(150)
    await p.screenshot({ path: path.join(dir, 'images', `${slug}.png`) }); fs.unlinkSync(html); console.log('rendered', slug)
  }
  await b.close()
})()
