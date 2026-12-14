import { test } from "node:test"
import assert from "node:assert/strict"
import { draftChanged, keepDraft } from "../scripts/drafts.mjs"

const items = [{ id: "1", draft: true }, { id: "2", draft: false }, { id: "3" }]

test("keepDraft adds each post's current Draft setting", () => {
    const out = keepDraft([{ id: "1", fieldData: {} }, { id: "2", fieldData: {} }, { id: "3", fieldData: {} }], items)
    assert.deepEqual(out.map(u => u.draft), [true, false, false])
})

test("keepDraft leaves a Draft setting the update asks for, and new posts", () => {
    const out = keepDraft([{ id: "2", draft: true, fieldData: {} }, { slug: "new", draft: true, fieldData: {} }], items)
    assert.deepEqual(out, [{ id: "2", draft: true, fieldData: {} }, { slug: "new", draft: true, fieldData: {} }])
})

test("keepDraft stops on a post that isn't there", () => {
    assert.throws(() => keepDraft([{ id: "9", fieldData: {} }], items), /No post with id 9/)
})

test("draftChanged finds posts saved with another Draft setting", () => {
    const after = new Map([["1", { draft: false }], ["2", { draft: false }]])
    assert.deepEqual(draftChanged([{ id: "1", draft: true }, { id: "2", draft: false }], after).map(u => u.id), ["1"])
})
