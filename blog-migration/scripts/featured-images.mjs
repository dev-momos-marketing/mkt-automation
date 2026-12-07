// Decides which posts get a featured image (the Banner field) from featured-images/posts.json.
// A post gets one only when it's a draft and its Banner is empty, so a banner someone chose, or a
// published post, is never changed. Used by scripts/add-featured-images.mjs.

// [{ slug, tool, industry?, alt }]: checks the list and returns its problems.
export function checkList(list, pngs) {
    const problems = []
    const seen = new Set()
    for (const entry of list) {
        if (!entry?.slug || !/^[a-z0-9-]+$/.test(entry.slug)) { problems.push(`bad slug: ${JSON.stringify(entry?.slug)}`); continue }
        if (seen.has(entry.slug)) problems.push(`${entry.slug} is listed twice`)
        seen.add(entry.slug)
        if (!String(entry.alt ?? "").trim()) problems.push(`${entry.slug} has no alt text`)
        if (!pngs.has(entry.slug)) problems.push(`${entry.slug} has no featured-images/images/${entry.slug}.png`)
    }
    return problems
}

// What to do with each listed post: "write", or "skip" with the reason, or a problem.
export function plan(list, items, bannerFieldId) {
    const writes = []
    const skips = []
    const problems = []
    for (const entry of list) {
        const item = items.find(i => i.slug === entry.slug)
        if (!item) { problems.push(`${entry.slug}: no post with this slug`); continue }
        if (!item.draft) { skips.push(`${entry.slug}: it's published, so it's left alone`); continue }
        const current = bannerUrl(item.fieldData?.[bannerFieldId]?.value)
        if (current) { skips.push(`${entry.slug}: its Banner is already set (${current})`); continue }
        writes.push({ id: item.id, ...entry })
    }
    return { writes, skips, problems }
}

// Framer's stock placeholder photo (a leaf on blue), which new posts get in their image fields.
// A Banner holding it counts as empty.
export const PLACEHOLDER_IMAGES = ["rlvUZruim7NVVpw48iYZqrmGbk"]

// The image's URL, or "" when the field is empty: no URL, or Framer's placeholder photo.
export function bannerUrl(value) {
    if (!value) return ""
    const url = (typeof value === "string" ? value : String(value.url ?? "")).trim()
    return PLACEHOLDER_IMAGES.some(id => url.includes(id)) ? "" : url
}
