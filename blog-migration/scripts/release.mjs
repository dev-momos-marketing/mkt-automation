// Picks the next post to take out of Draft, one a day, from release-queue.json.

// Today's date (YYYY-MM-DD) in the given time zone.
export function today(timeZone, now = new Date()) {
    return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

// queue: slugs in order. items: { slug, draft, publish } with publish as YYYY-MM-DD or "".
// Returns { next } with the first queued post that is still a draft, or { done } with the post
// already released today, or { finished: true } when no queued post is a draft. Slugs that aren't
// in Framer are listed in missing.
export function pickNext(queue, items, day) {
    const bySlug = new Map(items.map(i => [i.slug, i]))
    const missing = queue.filter(s => !bySlug.has(s))
    const queued = queue.filter(s => bySlug.has(s)).map(s => bySlug.get(s))
    const done = queued.find(i => !i.draft && i.publish === day)
    if (done) return { done: done.slug, missing }
    const next = queued.find(i => i.draft)
    if (!next) return { finished: true, missing }
    return { next: next.slug, left: queued.filter(i => i.draft).length - 1, missing }
}
