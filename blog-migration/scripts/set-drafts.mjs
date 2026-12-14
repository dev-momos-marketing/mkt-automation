// Turns Draft on for the named posts, so they stay off the site at the next publish. Nothing else on
// the post changes. A dry run unless --apply; never publishes.
//
// Usage: npm run drafts -- --posts slug-a,slug-b [--apply]
import { openBlogSession } from "./session.mjs"

const args = process.argv.slice(2)
const apply = args.includes("--apply")
const chosen = (args[args.indexOf("--posts") + 1] ?? "").split(/[,\s]+/).filter(s => s && args.includes("--posts"))
if (!chosen.length) throw new Error("Name the posts: --posts slug-a,slug-b.")
const say = text => console.log(`${apply ? "" : "[dry run] "}${text}`)

const session = await openBlogSession()
try {
    const { items } = await session.read()
    const missing = chosen.filter(s => !items.some(i => i.slug === s))
    if (missing.length) throw new Error(`No post with these slugs, nothing was changed: ${missing.join(", ")}.`)
    const updates = []
    for (const slug of chosen) {
        const item = items.find(i => i.slug === slug)
        if (item.draft) { say(`Skipped ${slug}: it's already a draft.`); continue }
        say(`${apply ? "Turning" : "Would turn"} Draft on for ${slug}.`)
        updates.push({ id: item.id, draft: true, fieldData: {} })
    }
    if (apply && updates.length) {
        await session.save(updates)
        console.log("Checked: every post is a draft.")
    }
    say(`${updates.length} posts ${apply ? "turned" : "would turn"} into drafts.`)
} finally {
    await session.disconnect()
}
say(apply ? "Nothing was published." : "Nothing was changed. Tick \"apply\" in the workflow to turn Draft on.")
