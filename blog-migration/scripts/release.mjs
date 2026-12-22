// Picks the next posts to take out of Draft, a set number a day, from release-queue.json.

// Today's date (YYYY-MM-DD) in the given time zone.
export function today(timeZone, now = new Date()) {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

// queue: slugs in order. items: { slug, draft, publish } with publish as YYYY-MM-DD or "".
// Returns { next, done, left, missing }: next is the queued drafts to release now, in order, so that
// perDay posts leave Draft on that day; done is the queued posts already released that day; left is
// how many queued drafts remain after next; missing is the slugs that aren't in Framer.
export function pickNext(queue, items, day, perDay = 1) {
    if (!Number.isInteger(perDay) || perDay < 1) throw new Error(`perDay must be a whole number of 1 or more, not ${perDay}.`)
    const bySlug = new Map(items.map(i => [i.slug, i]))
    const missing = queue.filter(s => !bySlug.has(s))
    const queued = queue.filter(s => bySlug.has(s)).map(s => bySlug.get(s))
    const done = queued.filter(i => !i.draft && i.publish === day).map(i => i.slug)
    const drafts = queued.filter(i => i.draft).map(i => i.slug)
    const next = drafts.slice(0, Math.max(0, perDay - done.length))
    return { next, done, left: drafts.length - next.length, missing }
}
