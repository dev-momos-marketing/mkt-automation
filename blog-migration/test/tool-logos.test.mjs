import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
const source = read("framer/BlogEmbeds.tsx")
const tools = JSON.parse(read("tool-logos.json"))
// The component imports framer, so its toolLogo() is taken from the source, without its types.
const body = source.match(/export function toolLogo\([\s\S]*?\{\n([\s\S]*?)\n\}/)[1]
const toolLogo = new Function("heading", "logos", body)

test("a numbered tool heading gets its logo", () => {
    const logos = { Medallia: "m.png", "Grade.us": "g.png" }
    assert.equal(toolLogo("2. Medallia", logos), "m.png")
    assert.equal(toolLogo("2. MEDALLIA", logos), "m.png")
    assert.equal(toolLogo("10. Grade.us", logos), "g.png")
    assert.equal(toolLogo("3. Medallia (formerly X)", logos), "m.png")
    for (const h of ["Medallia", "2. Set up Medallia", "1. constructor"]) assert.equal(toolLogo(h, logos), undefined)
})

test("every tool in the queued posts is in tool-logos.json", () => {
    for (const slug of JSON.parse(read("release-queue.json")).posts) {
        for (const [, h] of read(`posts/${slug}.html`).matchAll(/<h2>(\d+\. .*?)<\/h2>/g)) assert.ok(toolLogo(h, tools), `${slug}: ${h}`)
    }
})

test("every logo in BlogEmbeds is a Framer image for a known tool", () => {
    const logos = JSON.parse(source.match(/const TOOL_LOGOS: Record<string, string> = (\{[\s\S]*?\})\n/)[1])
    for (const [name, url] of Object.entries(logos)) {
        assert.ok(tools[name], name)
        assert.match(url, /^https:\/\/framerusercontent\.com\/images\//)
    }
})

test("every tool in the queued posts' comparison tables has a logo in BlogEmbeds", () => {
    const logos = JSON.parse(source.match(/const TOOL_LOGOS: Record<string, string> = (\{[\s\S]*?\})\n/)[1])
    for (const slug of JSON.parse(read("release-queue.json")).posts) {
        const names = [...read(`posts/${slug}.embeds/compare.html`).matchAll(/<td class="p"><a href="#[^"]*">(.*?)<\/a>/g)].map(m => m[1].replaceAll("&amp;", "&").replaceAll("&#39;", "'"))
        assert.ok(names.length > 0, slug)
        for (const name of names) assert.ok(toolLogo(`1. ${name}`, logos), `${slug}: ${name}`)
    }
})
