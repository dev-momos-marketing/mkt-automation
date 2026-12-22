import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { pickNext, today } from "../scripts/release.mjs"

const items = [
    { slug: "a", draft: false, publish: "2026-12-01" },
    { slug: "b", draft: true, publish: "2026-11-01" },
    { slug: "c", draft: true, publish: "" },
]

test("pickNext takes the first queued posts that are still drafts, perDay of them", () => {
    assert.deepEqual(pickNext(["a", "b", "c"], items, "2026-12-15"), { next: ["b"], done: [], left: 1, missing: [] })
    assert.deepEqual(pickNext(["a", "b", "c"], items, "2026-12-15", 2), { next: ["b", "c"], done: [], left: 0, missing: [] })
})

test("pickNext counts the queued posts that already left Draft today", () => {
    const live = [{ ...items[0], publish: "2026-12-15" }, ...items.slice(1)]
    assert.deepEqual(pickNext(["a", "b", "c"], live, "2026-12-15"), { next: [], done: ["a"], left: 2, missing: [] })
    assert.deepEqual(pickNext(["a", "b", "c"], live, "2026-12-15", 2), { next: ["b"], done: ["a"], left: 1, missing: [] })
})

test("pickNext lists slugs that aren't in Framer and has nothing to do when nothing is a draft", () => {
    assert.deepEqual(pickNext(["x", "a"], items, "2026-12-15", 2), { next: [], done: [], left: 0, missing: ["x"] })
})

test("pickNext refuses a perDay that isn't a whole number of 1 or more", () => {
    for (const perDay of [0, 1.5, "2"]) assert.throws(() => pickNext(["b"], items, "2026-12-15", perDay), /perDay/)
})

test("the queue file's perDay is valid", () => {
    const { posts, perDay } = JSON.parse(readFileSync(new URL("../release-queue.json", import.meta.url), "utf8"))
    assert.doesNotThrow(() => pickNext(posts, [], "2026-12-15", perDay))
})

test("today uses the time zone", () => {
    assert.equal(today("America/New_York", new Date("2026-12-15T03:00:00Z")), "2026-12-14")
})

test("every queued post has a file and appears once", () => {
    const { posts } = JSON.parse(readFileSync(new URL("../release-queue.json", import.meta.url), "utf8"))
    assert.equal(new Set(posts).size, posts.length)
    for (const slug of posts) assert.ok(existsSync(new URL(`../posts/${slug}.html`, import.meta.url)), slug)
})
