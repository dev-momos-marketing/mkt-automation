// Sets the Banner (featured image) of draft posts from featured-images/images/<slug>.png, as listed
// in featured-images/posts.json. Only drafts with an empty Banner are changed; nothing else on the
// post is touched. A dry run unless --apply (which uploads the images); never publishes.
//
// Usage: npm run featured-images -- --all [--apply]
//        npm run featured-images -- --posts slug-a,slug-b [--apply]
import { readFile, readdir } from "node:fs/promises"
import { COLLECTION } from "./lib.mjs"
import { bannerUrl, checkList, plan } from "./featured-images.mjs"
import { openBlogSession } from "./session.mjs"

const BANNER_FIELD = process.env.BLOG_BANNER_FIELD || "Banner"
const args = process.argv.slice(2)
const apply = args.includes("--apply")
const all = args.includes("--all")
const chosen = (args[args.indexOf("--posts") + 1] ?? "").split(/[,\s]+/).filter(s => s && args.includes("--posts"))
if (!all && !chosen.length) throw new Error("Name the posts: --posts slug-a,slug-b (or --all).")
const say = text => console.log(`${apply ? "" : "[dry run] "}${text}`)

const dir = new URL("../featured-images/", import.meta.url)
const fullList = JSON.parse(await readFile(new URL("posts.json", dir), "utf8"))
const pngs = new Set((await readdir(new URL("images/", dir))).filter(f => f.endsWith(".png")).map(f => f.replace(/\.png$/, "")))
const listProblems = checkList(fullList, pngs)
if (listProblems.length) throw new Error(`Fix featured-images/posts.json first:\n- ${listProblems.join("\n- ")}`)
const unknown = chosen.filter(s => !fullList.some(e => e.slug === s))
if (unknown.length) throw new Error(`Not in featured-images/posts.json: ${unknown.join(", ")}.`)
const list = all ? fullList : fullList.filter(e => chosen.includes(e.slug))

const session = await openBlogSession()
try {
    const { fields, items } = await session.read()
    const banner = fields.find(f => f.name === BANNER_FIELD)
    if (!banner) throw new Error(`"${COLLECTION}" has no "${BANNER_FIELD}" field. Set BLOG_BANNER_FIELD to its name.`)
    if (banner.type !== "image") throw new Error(`"${BANNER_FIELD}" is a ${banner.type} field, not an image field.`)

    const { writes, skips, problems } = plan(list, items, banner.id)
    if (problems.length) throw new Error(`Fix these first, nothing was written:\n- ${problems.join("\n- ")}`)
    for (const s of skips) say(`Skipped ${s}.`)

    const updates = []
    for (const w of writes) {
        if (!apply) { say(`Would set the Banner of ${w.slug} to images/${w.slug}.png ("${w.alt}").`); continue }
        const bytes = new Uint8Array(await readFile(new URL(`images/${w.slug}.png`, dir)))
        const asset = await session.uploadImage({ image: { bytes, mimeType: "image/png" }, name: `${w.slug}.png`, altText: w.alt })
        updates.push({ id: w.id, slug: w.slug, fieldData: { [banner.id]: { type: "image", value: asset.url, alt: w.alt } } })
        say(`Uploaded images/${w.slug}.png for ${w.slug}.`)
    }
    if (updates.length) {
        await session.save(updates.map(({ id, fieldData }) => ({ id, fieldData })))
        const after = await session.readBack()
        const wrong = updates.filter(u => !bannerUrl(after.get(u.id)?.fieldData?.[banner.id]?.value))
        if (wrong.length) throw new Error(`Saved, but the Banner is still empty on ${wrong.map(u => u.slug).join(", ")}. Check those posts.`)
        console.log("Checked: every post has its Banner.")
    }
    say(`${writes.length} posts ${apply ? "got" : "would get"} a featured image; ${skips.length} skipped.`)
} finally {
    await session.disconnect()
}
say(apply ? "Nothing was published." : "Nothing was changed. Tick \"apply\" in the workflow to set the Banners.")
