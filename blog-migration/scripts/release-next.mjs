// Takes the day's posts (perDay in release-queue.json) out of Draft, in queue order, and sets their
// Publish date to today. With --publish it then publishes the site and deploys it to momos.com, so they go live
// (with any other unpublished edits in Framer). A dry run unless --apply.
//
// Usage: npm run release [-- --apply [--publish]]
import { readFileSync } from "node:fs"
import { openBlogSession } from "./session.mjs"
import { pickNext, today } from "./release.mjs"
import { META_FIELDS } from "./posts.mjs"

const apply = process.argv.includes("--apply")
const publishSite = process.argv.includes("--publish")
const say = text => console.log(`${apply ? "" : "[dry run] "}${text}`)
const { posts: queue, perDay } = JSON.parse(readFileSync(new URL("../release-queue.json", import.meta.url), "utf8"))
const day = today(process.env.RELEASE_TIME_ZONE || "America/New_York")

const session = await openBlogSession()
let live = false
try {
    const { fields, items } = await session.read()
    const publish = fields.find(f => f.name === META_FIELDS.publish)
    if (!publish) throw new Error(`No "${META_FIELDS.publish}" field in the Blog collection.`)
    const dateOf = item => String(item.fieldData?.[publish.id]?.value ?? "").slice(0, 10)
    const pick = pickNext(queue, items.map(i => ({ slug: i.slug, draft: Boolean(i.draft), publish: dateOf(i) })), day, perDay)
    if (pick.missing.length) console.log(`Not in Framer, skipped: ${pick.missing.join(", ")}.`)
    if (pick.done.length) say(`${pick.done.join(", ")} already left Draft today (${day}).`)
    if (pick.next.length) {
        const names = pick.next.join(", ")
        say(`${apply ? "Taking" : "Would take"} ${names} out of Draft, with Publish date ${day}. ${pick.left} left in the queue after that.`)
        if (apply) {
            const picked = pick.next.map(slug => items.find(i => i.slug === slug))
            await session.save(picked.map(item => ({ id: item.id, draft: false, fieldData: { [publish.id]: { type: "date", value: `${day}T00:00:00.000Z` } } })))
            console.log(`Checked: out of Draft: ${names}.`)
        }
    }
    live = pick.done.length + pick.next.length > 0
    if (!live) say("Every post in the queue is out of Draft.")
    if (live && publishSite) {
        if (apply) console.log(`Live on ${(await session.publishAndDeploy()).join(", ")}.`)
        else say("Would publish the site and deploy it to momos.com.")
    }
} finally {
    await session.disconnect()
}
if (!apply) say("Nothing was changed.")
else if (!(live && publishSite)) console.log("Nothing was published.")
