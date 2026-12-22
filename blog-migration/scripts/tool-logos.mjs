// Uploads the tool logos in tool-logos/ to Framer and prints the TOOL_LOGOS block for
// framer/BlogEmbeds.tsx, which shows each one before its tool's heading. tool-logos.json maps each
// tool's name, as in its heading, to its file. Paste the block into BlogEmbeds.tsx, commit it, and run
// the Blog setup workflow. A dry run unless --apply; changes no posts and never publishes.
//
// Usage: npm run tool-logos [-- --apply]
import { existsSync, readFileSync } from "node:fs"
import { openBlogSession } from "./session.mjs"

const apply = process.argv.includes("--apply")
const tools = JSON.parse(readFileSync(new URL("../tool-logos.json", import.meta.url), "utf8"))
const path = file => new URL(`../tool-logos/${file}`, import.meta.url)
const ready = Object.entries(tools).filter(([, t]) => existsSync(path(t.file)))
const without = Object.keys(tools).filter(n => !existsSync(path(tools[n].file)))
console.log(`${apply ? "Uploading" : "[dry run] Would upload"} ${ready.length} logos. Without a file: ${without.join(", ") || "none"}.`)
if (apply) {
    const session = await openBlogSession()
    try {
        const urls = {}
        const byFile = new Map()
        for (const [name, { file }] of ready) {
            if (!byFile.has(file)) {
                const image = { bytes: new Uint8Array(readFileSync(path(file))), mimeType: "image/png" }
                byFile.set(file, (await session.uploadImage({ image, name: file })).url)
            }
            urls[name] = byFile.get(file)
        }
        console.log(`const TOOL_LOGOS: Record<string, string> = ${JSON.stringify(urls, null, 4)}`)
    } finally {
        await session.disconnect()
    }
}
