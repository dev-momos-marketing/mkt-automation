import { test } from "node:test"
import assert from "node:assert/strict"
import { readFile, readdir } from "node:fs/promises"
import { bannerUrl, checkList, plan } from "../scripts/featured-images.mjs"

const dir = new URL("../featured-images/", import.meta.url)

test("every listed post has its 1200×628 PNG at 2× and alt text", async () => {
    const list = JSON.parse(await readFile(new URL("posts.json", dir), "utf8"))
    const pngs = new Set((await readdir(new URL("images/", dir))).filter(f => f.endsWith(".png")).map(f => f.replace(/\.png$/, "")))
    assert.deepEqual(checkList(list, pngs), [])
    for (const { slug } of list) {
        const png = await readFile(new URL(`images/${slug}.png`, dir))
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2400, 1256], slug)
    }
})

test("checkList finds duplicates, missing PNGs and missing alt text", () => {
    const problems = checkList([{ slug: "a", alt: "A" }, { slug: "a", alt: "A" }, { slug: "b", alt: "" }, { slug: "c", alt: "C" }], new Set(["a", "b"]))
    assert.deepEqual(problems, ["a is listed twice", "b has no alt text", "c has no featured-images/images/c.png"])
})

test("only drafts with an empty Banner are written", () => {
    const list = ["empty", "set", "live", "gone"].map(slug => ({ slug, alt: slug }))
    const items = [
        { id: "1", slug: "empty", draft: true, fieldData: {} },
        { id: "2", slug: "set", draft: true, fieldData: { B: { type: "image", value: { url: "x" } } } },
        { id: "3", slug: "live", draft: false, fieldData: {} },
        { id: "4", slug: "blank", draft: true, fieldData: { B: { type: "image", value: { url: "" } } } },
    ]
    list.push({ slug: "blank", alt: "blank" })
    const { writes, skips, problems } = plan(list, items, "B")
    assert.deepEqual(writes.map(w => [w.id, w.slug]), [["1", "empty"], ["4", "blank"]])
    assert.equal(skips.length, 2)
    assert.deepEqual(problems, ["gone: no post with this slug"])
})

test("bannerUrl treats an image without a URL, or Framer's placeholder, as empty", () => {
    assert.equal(bannerUrl(undefined), "")
    assert.equal(bannerUrl({ url: "" }), "")
    assert.equal(bannerUrl({}), "")
    assert.equal(bannerUrl({ url: "https://framerusercontent.com/images/rlvUZruim7NVVpw48iYZqrmGbk.jpg" }), "")
    assert.equal(bannerUrl({ url: "https://framerusercontent.com/a.png" }), "https://framerusercontent.com/a.png")
})
