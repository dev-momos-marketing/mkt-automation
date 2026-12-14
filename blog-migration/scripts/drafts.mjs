// Keeps each post's Draft setting when posts are saved. Framer's addItems treats a saved post with
// no "draft" as published, so a save that only meant to change a field would also turn Draft off.

// Adds each existing post's current Draft setting to updates that don't set one.
// items: the posts as read from Framer. Throws if an update names a post that isn't there.
export function keepDraft(updates, items) {
    const draftById = new Map(items.map(i => [i.id, Boolean(i.draft)]))
    return updates.map(u => {
        if (!u.id || "draft" in u) return u
        if (!draftById.has(u.id)) throw new Error(`No post with id ${u.id}; nothing was saved.`)
        return { ...u, draft: draftById.get(u.id) }
    })
}

// The updates whose saved post has a different Draft setting than asked for.
export function draftChanged(updates, after) {
    return updates.filter(u => u.id && "draft" in u && Boolean(after.get(u.id)?.draft) !== u.draft)
}
