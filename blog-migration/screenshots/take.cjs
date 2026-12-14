// Takes a homepage screenshot for a blog post: node screenshots/take.cjs <name>=<url> ...
// Saves screenshots/<name>.jpg at 1440×900, like the other screenshots here. Look at each one: a
// cookie banner or pop-up can cover the page. Add  --click "<button text>"  after a pair to click
// a button (e.g. "Accept") before the shot.
const { chromium } = require('playwright'); const path = require('path')
const args = process.argv.slice(2)
;(async () => {
  const b = await chromium.launch()
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36' })
  for (let i = 0; i < args.length; i++) {
    const [name, url] = args[i].split(/=(.+)/)
    const click = args[i + 1] === '--click' ? args[(i += 2)] : null
    const p = await ctx.newPage()
    try {
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 })
      await p.waitForTimeout(4000)
      if (click) await p.getByRole('button', { name: click }).first().click({ timeout: 5000 }).catch(() => console.log(`${name}: no "${click}" button`))
      await p.waitForTimeout(1000)
      await p.screenshot({ path: path.join(__dirname, `${name}.jpg`), type: 'jpeg', quality: 80 })
      console.log('saved', name)
    } catch (e) { console.log(`${name}: failed (${e.message.split('\n')[0]})`) }
    await p.close()
  }
  await b.close()
})()
