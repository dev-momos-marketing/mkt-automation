// Takes the next post in release-queue.json out of Draft and sets its Publish date to today, once a
// day. It goes live at the next publish in Framer. A dry run unless --apply; never publishes.
//
// Usage: npm run release [-- --apply]
import { readFileSync } from "node:fs"
import { openBlogSession } from "./session.mjs"
import { pickNext, today } from "./release.mjs"
import { META_FIELDS } from "./posts.mjs"

const apply = process.argv.includes("--apply")
const say = text => console.log(`${apply ? "" : "[dry run] "}${text}`)
const queue = JSON.parse(readFileSync(new URL("../release-queue.json", import.meta.url), "utf8")).posts
const day = today(process.env.RELEASE_TIME_ZONE || "America/New_York")

const session = await openBlogSession()
try {
    const { fields, items } = await session.read()
    const publish = fields.find(f => f.name === META_FIELDS.publish)
    if (!publish) throw new Error(`No "${META_FIELDS.publish}" field in the Blog collection.`)
    const dateOf = item => String(item.fieldData?.[publish.id]?.value ?? "").slice(0, 10)
    const pick = pickNext(queue, items.map(i => ({ slug: i.slug, draft: Boolean(i.draft), publish: dateOf(i) })), day)
    if (pick.missing.length) console.log(`Not in Framer, skipped: ${pick.missing.join(", ")}.`)
    if (pick.done) say(`${pick.done} already left Draft today (${day}); nothing to do.`)
    else if (pick.finished) say("Every post in the queue is out of Draft.")
    else {
        const item = items.find(i => i.slug === pick.next)
        say(`${apply ? "Taking" : "Would take"} ${pick.next} out of Draft, with Publish date ${day}. ${pick.left} left in the queue after it.`)
        if (apply) {
            await session.save([{ id: item.id, draft: false, fieldData: { [publish.id]: { type: "date", value: `${day}T00:00:00.000Z` } } }])
            console.log(`Checked: ${pick.next} is out of Draft. Publish the site in Framer to put it live.`)
        }
    }
} finally {
    await session.disconnect()
}
say(apply ? "Nothing was published." : "Nothing was changed.")
