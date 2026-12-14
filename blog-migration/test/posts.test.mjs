import { test } from "node:test"
import assert from "node:assert/strict"
import { readFile, readdir } from "node:fs/promises"
import { checkPost, embedLines } from "../scripts/posts.mjs"

const paths = new Set(["/blog/a", "/glossary/b", "/rockie"])
const embeds = new Map([["x1", "<div></div>"]])

test("checkPost accepts a well-formed body with known embeds and links", () => {
    const html = '<p>Hi <a href="/blog/a">a</a> and <a href="/glossary/b/">b</a>.</p><p>⟦embed:x1⟧</p><h2>T</h2><ul><li><strong>X:</strong> y</li></ul>'
    assert.deepEqual(checkPost(html, { embeds, paths }), [])
})

test("checkPost reports broken tags, unknown embeds and bad links", () => {
    const problems = checkPost('<h1>T</h1><p>⟦embed:zz⟧</p><p><a href="/blog/nope">n</a><a href="glossary/b">r</a><a href="/blog/a">1</a><a href="/blog/a">2</a><div>', { embeds, paths })
    assert.ok(problems.some(p => p.includes("H1")))
    assert.ok(problems.some(p => p.includes("embed zz")))
    assert.ok(problems.some(p => p.includes("/blog/nope")))
    assert.ok(problems.some(p => p.includes("should start with /")))
    assert.ok(problems.some(p => p.includes("linked twice")))
    assert.ok(problems.some(p => p.includes("<div>")))
    assert.ok(problems.some(p => p.includes("never closed")))
})

test("every post in posts/ is well-formed", async () => {
    const dir = new URL("../posts/", import.meta.url)
    for (const file of (await readdir(dir)).filter(f => f.endsWith(".html"))) {
        const html = await readFile(new URL(file, dir), "utf8")
        const problems = checkPost(html, { embeds: new Map(embedLines(html).map(id => [id, ""])), paths: { has: () => true } })
        assert.deepEqual(problems, [], file)
    }
})

test("newPostFields maps posts/<slug>.json to the Blog fields and names what's wrong", async () => {
    const { newPostFields } = await import("../scripts/posts.mjs")
    const fields = [
        { id: "t", name: "Title" }, { id: "d", name: "Description" }, { id: "p", name: "Publish" }, { id: "m", name: "Migrated" },
        { id: "a", name: "Author Name", cases: [{ id: "a1", name: "Vincent Nguyen" }] },
        { id: "g", name: "Tags", cases: [{ id: "g1", name: "Software Recommendations" }] },
    ]
    const ok = newPostFields({ title: "T", description: "D", author: "Vincent Nguyen", tag: "Software Recommendations", publish: "2026-12-09" }, fields)
    assert.deepEqual(ok.problems, [])
    assert.deepEqual(ok.fieldData, {
        t: { type: "string", value: "T" }, d: { type: "string", value: "D" },
        a: { type: "enum", value: "a1" }, g: { type: "enum", value: "g1" },
        p: { type: "date", value: "2026-12-09T00:00:00.000Z" }, m: { type: "boolean", value: true },
    })
    const bad = newPostFields({ title: "", author: "Nobody", tag: "Software Recommendations", publish: "Dec 9" }, fields)
    assert.equal(bad.problems.length, 4)
})

test("every posts/<slug>.json describes a new post the Blog collection can take", async () => {
    const { newPostFields } = await import("../scripts/posts.mjs")
    // The Author Name and Tags cases in Framer (December 2026); Blog write checks the live ones.
    const cases = names => names.map((name, i) => ({ id: `c${i}`, name }))
    const fields = [
        { id: "t", name: "Title" }, { id: "d", name: "Description" }, { id: "p", name: "Publish" }, { id: "m", name: "Migrated" },
        { id: "a", name: "Author Name", cases: cases(["Sai Alluri & Andrew Liu, Co-Founders", "Sai Alluri, CEO & Co-Founder", "Andrew Liu, Co-Founder", "Amanda Jacob", "John Lim", "Vincent Nguyen", "Thy Pham", "Bailey Liu"]) },
        { id: "g", name: "Tags", cases: cases(["Tech & Product Updates", "Restaurant Marketing", "BI & Analytics", "Customer Feedback", "Software Recommendations", "AI for Restaurants", "Restaurant Management Playbook"]) },
    ]
    const dir = new URL("../posts/", import.meta.url)
    const files = await readdir(dir)
    for (const file of files.filter(f => f.endsWith(".json"))) {
        const meta = JSON.parse(await readFile(new URL(file, dir), "utf8"))
        assert.deepEqual(newPostFields(meta, fields).problems, [], file)
        assert.ok(files.includes(file.replace(/\.json$/, ".html")), `${file} has no matching .html`)
    }
})

test("every image in posts/ has alt text and a Framer or screenshots/ source", async () => {
    const { access } = await import("node:fs/promises")
    const dir = new URL("../posts/", import.meta.url)
    for (const file of (await readdir(dir)).filter(f => f.endsWith(".html"))) {
        const html = await readFile(new URL(file, dir), "utf8")
        for (const [tag] of html.matchAll(/<img\b[^>]*>/gi)) {
            const src = tag.match(/\bsrc="([^"]*)"/)?.[1] ?? ""
            assert.match(tag, /\balt="[^"]+"/, `${file}: ${tag}`)
            if (/^https:\/\/framerusercontent\.com\//.test(src)) continue
            assert.match(src, /^screenshots\/[a-z0-9._-]+\.(jpg|png)$/, `${file}: ${src}`)
            await access(new URL(`../${src}`, import.meta.url))
        }
    }
})
