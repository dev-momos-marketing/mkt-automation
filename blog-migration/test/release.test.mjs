import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { pickNext, today } from "../scripts/release.mjs"

const items = [
    { slug: "a", draft: false, publish: "2026-12-01" },
    { slug: "b", draft: true, publish: "2026-11-01" },
    { slug: "c", draft: true, publish: "" },
]

test("pickNext takes the first queued post that is still a draft", () => {
    assert.deepEqual(pickNext(["a", "b", "c"], items, "2026-12-15"), { next: "b", left: 1, missing: [] })
})

test("pickNext does nothing when a queued post already left Draft today", () => {
    const live = [{ ...items[0], publish: "2026-12-15" }, ...items.slice(1)]
    assert.deepEqual(pickNext(["a", "b", "c"], live, "2026-12-15"), { done: "a", missing: [] })
})

test("pickNext lists slugs that aren't in Framer and finishes when nothing is a draft", () => {
    assert.deepEqual(pickNext(["x", "a"], items, "2026-12-15"), { finished: true, missing: ["x"] })
})

test("today uses the time zone", () => {
    assert.equal(today("America/New_York", new Date("2026-12-15T03:00:00Z")), "2026-12-14")
})

test("every queued post has a file and appears once", () => {
    const { posts } = JSON.parse(readFileSync(new URL("../release-queue.json", import.meta.url), "utf8"))
    assert.equal(new Set(posts).size, posts.length)
    for (const slug of posts) assert.ok(existsSync(new URL(`../posts/${slug}.html`, import.meta.url)), slug)
})
