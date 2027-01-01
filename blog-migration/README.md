# Blog migration

Moving every momos.com blog post from the template's fixed blocks (`Section Title 1` / `Section 1` … `Section 26`, with 140 Embed layers between them) to **one rich-text field per post**, with each post's own embeds moved in with it. Today every post downloads every embed (a 962 KB script), which makes the pages heavy.

**How embeds work after the move.** Framer's API leaves components out of rich-text fields (checked: a Blog Embed inserted by hand comes back as nothing), so a script can't place them there. Instead, each post's **Content** has a line like `⟦embed:Eo0D3eGLd⟧` where an embed goes, its **Embeds** field holds that embed's code, and the **BlogEmbeds** component on the template puts each embed at its line. Embeds without scripts are in the server's HTML, so Google reads them as it does today.

| Step | What | How |
| --- | --- | --- |
| 1 | **Inventory**: the fields, posts and every embed with its post and place | **Blog inventory** workflow (done) |
| 2 | Add the **Content**, **Embeds** and **Migrated** fields and the **BlogEmbeds** / **HtmlEmbed** components | **Blog setup** workflow |
| 3 | Can a script put a component in rich text? No: embeds use `⟦embed:…⟧` lines and BlogEmbeds | (done) |
| 4 | Dry run: every post merged, with previews, writing nothing | **Blog inventory** workflow (done) |
| 5 | Set up the template (by hand, once), then migrate 3 posts and check them | below, then **Blog migrate** |
| 6 | Migrate the rest | **Blog migrate** with `all` |
| 7 | Delete the old Section blocks, the 140 Embed layers and the old fields: **this is what makes pages light** | by hand in Framer |

The scripts never delete, and only the daily Blog release workflow publishes (see Daily release). A person does the rest in Framer.

## Step 1: inventory

### Setup (once)

GitHub → **mkt-automation → Settings → Secrets and variables → Actions**:

| Kind | Name | Value |
| --- | --- | --- |
| Repository secret | `FRAMER_API_KEY` | a Framer API key (Framer → Site Settings → General → API keys). The glossary's key works |

Add it as a **repository** secret, not an environment secret, and in this repo, not the glossary one. The project link defaults to Momos-Website-2025; set a `FRAMER_PROJECT_URL` variable only to point it elsewhere.

If the collection isn't called `Blog`, also add a variable `BLOG_COLLECTION` with its name. The blog post template is found by its link to the collection, or else at `/blog/:slug`; if the summary says it wasn't found, add a variable `BLOG_TEMPLATE_PATH` with one of the paths it lists.

### Run it

**Actions → Blog inventory → Run workflow**. When it's done, the run page shows the summary, and **Artifacts → blog-inventory** has the files. It runs two scripts:

- `npm run inventory` reads Framer through the API: the collection's fields and posts, and the template's layers.
- `npm run dryrun` merges every post into one body (step 4, below).
- `npm run embeds` reads every Embed in the template from the published site. Framer's API doesn't always return these embeds' code and never says which post shows each one, but the template's compiled code on momos.com holds each one's HTML, its visibility rule (`slug is "seo-for-restaurants"`), its section and its translations. It needs no API key.

| File | What's in it |
| --- | --- |
| `summary.md` | The headline numbers: posts, sections used, embeds, translations, weight |
| `fields.csv` | Every Blog field, its type and how many posts fill it in |
| `posts.csv` | Every post: highest section used, other fields used, languages translated into |
| `template-outline.txt` | The blog template's layer tree |
| `live/embeds.csv` | Every embed: the post(s) that show it, its rule, its section, size, scripts, translations |
| `live/posts.csv` | Every post with embeds: which ones, in order, and in which section |
| `live/embeds/<id>.html` | Each embed's HTML; `<id>.<language>.html` for each translation |
| `blog-items.json`, `embeds.csv`, `embed-nodes.json` | Raw data from the API, for writing the migration in step 4 |

Or locally (`embeds` alone needs no settings):

```bash
cd blog-migration && npm ci && npm run inventory && npm run embeds
```

### What it found (October 28, 2026)

- 115 posts, every one translated into French, Spanish and Japanese, using up to 26 Section blocks.
- **140 embeds, 792 KB of HTML, inside a 962 KB script that every blog post downloads**, with 3 translation files of the same size. A post shows 0 to 10 of them; 45 of 112 live posts show any.
- Each embed is shown by a rule on a CMS field (`vhLy0TtfC`) that usually holds the post's slug, so the embed-to-post mapping is read automatically. Some posts hold another post's slug there (duplicated posts kept the original's value) or nothing, and show those embeds on the live site; the migration reads each post's own value, and the embeds report's post lists assume the slug: 139 belong to exactly one post, and one (`RnVRZQ7G9`) has an empty rule and shows nowhere.
- Checked on six live posts: the embeds on each page are exactly the ones the script lists.

## Step 2: fields and components

`framer/HtmlEmbed.tsx` is the one embed blog posts will use, in place of the Embed layers in the template. Paste HTML (with its own `<style>` and `<script>`) or a URL.

- **Loads on scroll.** Nothing loads until the embed is about 600px from the screen, and a post only ever loads the embeds it contains.
- **Sandboxed by default.** The HTML runs in its own frame: its CSS and scripts can't break the page or read visitors' cookies. The frame resizes to fit its content as it changes. Links such as `/blog/...` open in the main window. Poppins is loaded inside, so text matches the site.
- **Inline mode**, for trusted HTML that has to reach the page itself (the same way the glossary renders its HTML). Its text is in the page's HTML from the start, so Google reads it; its scripts run on scroll.
- A URL embed keeps its **Min height**, because a page from another site can't report its height.

| Property | What it does |
| --- | --- |
| Mode | Sandboxed (default) or Inline |
| HTML | The code to embed |
| URL | A page to embed instead, if HTML is empty (sandboxed only) |
| Title | Read out by screen readers |
| Min height | Space kept before it loads; also a URL embed's height |
| Load | On scroll (default) or at once |

### Add the fields and the component: the Blog setup workflow

**Actions → Blog setup → Run workflow.** Leave **apply** unticked the first time: it's a dry run and lists what it would do. Read that on the run page, then run it again with **apply** ticked. It:

- adds a **Content** field (formatted text) for each post's merged body, an **Embeds** field (plain text) for its embeds' code, and a **Migrated** field (on/off), which decides which posts the template shows in the new layout;
- creates the **BlogEmbeds** and **HtmlEmbed** code components from `framer/`, or updates them if the copies in Framer differ, and puts one back as it was if Framer finds a type error.

It never removes or changes an existing field, touches no other collection or code file, and never publishes. Running it again changes nothing that's already in place. It stops without changing anything if the Blog collection already has a field with one of those names that's the wrong type, or a Content field that posts already use (the migration would overwrite it); add a repo variable `BLOG_CONTENT_FIELD`, `BLOG_EMBEDS_FIELD` or `BLOG_MIGRATED_FIELD` with another name in that case. (Fields from an earlier setup run, recognised by Migrated being there, are reused as they are.)

From here on, `framer/` in this repo has the master copies: edits made to the component in Framer are overwritten by the next setup run. If you already added HtmlEmbed by hand, the setup replaces it with this repo's version.

Or locally: `cd blog-migration && npm run setup` (dry run), then `npm run setup -- --apply`.

## Step 4: dry run

`npm run dryrun` builds every post's single body, in English and each translation, from the inventory's data, and writes nothing to Framer. It runs in the same **Blog inventory** workflow; the files are in the `dryrun/` folder of its download.

How a post is merged (`scripts/merge.mjs`):

- Its `Section Title N` / `Section N` pairs, in number order, each title as an `<h2>` and each body as it is. Empty sections are skipped.
- Only sections 1–20: the template has no frames for 21–26, so text there has never been on the site, and it stays out with a warning (3 posts have some). To include it, add a repo variable `BLOG_MAX_SECTION` set to `26`.
- Its own embeds where the template showed them: after the text of their section, in template order. Each is a line `⟦embed:Eo0D3eGLd⟧`, which the BlogEmbeds component replaces with the embed (step 5).
- An embed inside a section the post leaves empty is left out, with a warning: Framer hides the empty section, embed and all, so the live page doesn't show it either. Embeds between sections ("after Section 7") are kept.
- Translations: each section in the post's translation, falling back to English where a translation is missing, as the site does today. Embeds use their own translations.
- Embeds without a rule (the sidebar) stay part of the template.

| File | What's in it |
| --- | --- |
| `dryrun/index.html` | Every post: sections, embeds, words, size, how much is translated, warnings, links to its previews |
| `dryrun/preview/<slug>.<lang>.html` | The merged post as it would read, with each embed shown in place (outlined in red), and a link to the live page |
| `dryrun/content/<slug>.<lang>.html` | The exact value the migration would write into the `Content` field |
| `dryrun/report.csv` | The index as a spreadsheet |

Unzip the download and open `dryrun/index.html` in a browser.

## Step 5: template and migration

### The template (by hand in Framer, once)

On the blog post template (`/blog/:slug`), inside **Blog content → Body**:

1. **The new body**: add a frame next to the Section frames, say **New body**, with a vertical stack. Inside it:
   - a text layer connected to **Content**. The quickest way to get the right styles is to duplicate the text layer inside **Section 2** (the one connected to Section 2), move the copy into New body, and connect it to Content instead;
   - below it, the **BlogEmbeds** component (Assets → Code), width Fill, with its **Embeds** property connected to the **Embeds** field.
2. **Show one or the other**: set New body's visibility to show when **Migrated** is on, and the old Section frames (or the frame that holds them) to show when Migrated is off.
3. Preview a migrated post and an unmigrated one. Don't publish until both look right.

### Migrate

**Actions → Blog migrate → Run workflow**, with the post slugs (comma-separated) or `all`:

- leave **apply** unticked first: the run page lists what each post would get (sections, embeds, languages, embeds left out and why), and the **blog-migrate** download has each post's Content and Embeds;
- tick **apply** to write them. It reads the posts back and checks every embed line was kept;
- **undo** switches Migrated off for those posts, so they show the old layout again (Content and Embeds are kept);
- a post whose Content already has something in it (someone edited it) is skipped unless **overwrite** is ticked.

A language is written only where every section of the post is translated; otherwise that language keeps showing English, as Framer does today. It never changes the old Section fields and never publishes.

### Adding an embed to a post later

In the post's **Content**, add a line with `⟦embed:any-name⟧` where it should go, and add its code to the post's **Embeds** field:

```html
<template data-embed="any-name">
<div>…your HTML, <style> and <script>…</div>
</template>
```

Embeds with a `<script>` run in a sandboxed frame; others are part of the page. Translate the Embeds field like any other field.

### Speed

The pages get lighter in step 7, when the old Section blocks and their 140 Embed layers are deleted from the template: until then every post still downloads them. Cleanup can go post by post: once a migrated post is checked, the embeds that belong only to it (`live/embeds.csv` says which) can be deleted.


## Internal links

**Actions → Blog links → Run workflow** adds a few links to each post's Content: to other blog posts and to glossary terms, where their topic is mentioned in the text. Leave **apply** unticked first: the run page lists every link, and the **blog-links** download has `report.csv` with the sentence each link sits in. Tick **apply** to add them.

- Targets: published posts (not drafts or `-copy` duplicates) and every glossary term in the sitemap. Each gets anchor phrases from its slug and title (`best-restaurant-loyalty-software` → "restaurant loyalty software"); a phrase two posts share is dropped, and a glossary term wins over a post.
- Rules (`scripts/linking.mjs`): at most **max** new links per post (default 4), one per paragraph, each page once, the first mention only; never in headings, embed lines or existing links, never to the post itself or to a page it already links to.
- English text only. Translated anchor text differs per language, so translations are left as they are.
- Each run adds up to **max** more links per post, so run it on new posts only (name them in **posts**). It never publishes.

## Fixing dead links

`link-fixes.json` lists dead links found on the live blog and glossary, each with the page that replaces it, or `null` to remove the link and keep its text. **Actions → Blog fix links → Run workflow** changes them in every text field of the Blog and Glossary collections, in English and in each translation (a translation keeps its status). A push that changes the list runs the dry run; the **blog-fix-links** download has `report.csv` with every link changed. Tick **apply** to save. It checks each new link loads on momos.com first, and lists any dead link it can't find in the CMS: those sit in an Embed layer on the template and are fixed by hand. If the glossary collection's name doesn't contain "Glossary", set a `GLOSSARY_COLLECTION` variable.

## Glossary wording

`glossary-wording.json` brings the Glossary's English text in line with the brand guide's tone of voice (Marketing Brand Guide, 01): guests, not customers; agent, never assistant or copilot; resolves, not replies; sentence case. Each phrase edit is exact and chosen by hand: a "customer" in a quoted study, another company's policy, an industry name or metric, an "also called" synonym, a case-study figure or a search-style FAQ question stays. Each term's name goes to sentence case in its title, headings and short labels, where the article already writes it that way; names in `keepNames` (Net Promoter Score…) keep their capitals, and book titles are left alone.

**Actions → Glossary wording → Run workflow**: the run page lists every text before and after, and the **glossary-wording** download has `report.csv`. A push that changes the list runs the dry run. Tick **apply** to save. Translations aren't changed.

## Rewriting a post

A post's body can be written in this repo: `posts/<slug>.html`, from the first H2 on (the title stays in its own field), with `<p>⟦embed:ID⟧</p>` where each of its embeds goes. Use `<h2>`/`<h3>`, `<p>`, `<ul>`/`<ol>`/`<li>`, `<strong>`, `<em>` and `<a href="/blog/slug">` or `/glossary/slug`.

**Actions → Blog write → Run workflow** with the slug. The dry run checks the HTML, that each embed line has code in the post's Embeds field and that every link goes to a page in the sitemap, and lists the word count before and after. Tick **apply** to save it to Content; the run reads it back to check the embed lines. The post's translations stay as they are and are marked **needs review** in Framer's localization. It never publishes.

New interactive embeds (calculators and the like) go in `posts/<slug>.embeds/<id>.html`, with a `<p>⟦embed:<id>⟧</p>` line in the post. The run adds each one to the post's Embeds field, or replaces the embed with that id, and keeps the others. An embed with a `<script>` runs in a sandboxed frame that grows to fit, so scope its CSS to an element id, load Poppins in it, and put the initial result in the HTML.

**A new post** (one that isn't in Framer yet) also needs `posts/<slug>.json` with its other fields:

```json
{ "title": "14 Best Tattle Alternatives for Restaurant Guest Feedback (2027)", "description": "One or two sentences for search results.", "author": "Vincent Nguyen", "tag": "Software Recommendations", "publish": "2026-12-09" }
```

`author` and `tag` are the names of an Author Name and a Tags option in Framer. Blog write then creates the post as a **draft** with Migrated on; a person adds the banner (or runs Featured images), turns Draft off and publishes. For a post that already exists, the same file replaces its Title and Description (the other fields stay).

A post saved this way is overwritten from the file the next time it's written, so make later edits in the file. The Blog links run doesn't change the file: add links to it by hand.

## FAQs

`faqs/<slug>.json` holds a post's FAQ: a heading ("Restaurant Guest Experience: FAQ") and 4–6 questions with answers of 2–4 sentences. **Actions → Blog FAQs** (posts `all`, or slugs) adds each one to the end of its post's English Content, as an H2 with the questions as H3s. Leave **apply** unticked first: the run page lists every post and its questions.

- A post that already has an FAQ heading is skipped, so running it again never adds a second FAQ. A post written from `posts/<slug>.html` is skipped too: its FAQ goes in that file.
- Before saving, it checks the house style (`scripts/faq.mjs`): 4–6 questions, 2–4 sentences per answer, no "X, not Y", no hype words, and no number that isn't already in the post. `npm test` checks the files' form.
- A heading left empty at the very end of a post ("5. Build local backlinks", "v": leftovers from the old section layout) is removed first, and the dry run names it.
- Translations are kept and marked **needs review**. It never publishes.

## Key takeaways

`takeaways/<slug>.json` holds a post's 3–5 key takeaways (`{"items": ["…"]}`). **Actions → Blog takeaways** (posts `all`, or slugs) shows them in a box at the top of the post: the box is the post's `keyTakeaways` embed, without scripts (so it's in the page's HTML for search engines), and a `⟦embed:keyTakeaways⟧` line goes first in its Content.

- Running it again updates each box from its file and never adds a second line; posts whose box is unchanged are skipped.
- A post written from `posts/<slug>.html` is skipped: its box is in that file (the line, and `posts/<slug>.embeds/keyTakeaways.html`).
- It checks the house style (`scripts/takeaways.mjs`): 3–5 takeaways of one or two sentences, no "X, not Y", no hype words, no number the post doesn't contain.
- Translated pages don't show the box until their text gets the line; their Content is marked **needs review**. It never publishes.

## Alfie and Rockie banners

`banners.json` names one or two banners for each post (`["rockieRanked", "alfiePeek"]`): the first leads, about a third of the way in; the second follows, about two thirds in. The designs are in `scripts/banners.mjs`:

| Banner | Agent | What it shows |
| --- | --- | --- |
| `alfieReply` | Alfie | A guest complaint and Alfie's recovery reply, with a "See Alfie in action" button |
| `alfieInbox` | Alfie | "Every review, answered.": Google, Yelp and TripAdvisor reviews marked Replied |
| `alfieNight` | Alfie | "Alfie works the night shift.": a 2:47 AM guest question and Alfie's answer |
| `alfieQuiz` | Alfie | "A 1-star review lands at 9 pm on Friday…": picking an answer shows "With Alfie: within minutes" |
| `proof` | Alfie | A Papa Murphy's receipt: $2M+ recovered, 97.7% of review replies automated (its case study) |
| `rockieAnswer` | Rockie | "Which locations dropped CSAT last week?" with the answer and the reason |
| `rockieRanked` | Rockie | "Every location, ranked. The why included.": a location leaderboard |
| `rockieReport` | Rockie | "Your locations, summed up before your coffee.": a 7:00 phone report |
| `duo` | Both | Alfie talks to your guests; Rockie tells you what they're saying |
| `alfiePeek`, `rockiePeek` | One | A one-line strip with the agent peeking in |

**Actions → Blog banners** (posts `all`, or slugs) puts each banner's `⟦embed:bnRockieRanked⟧` line in the post's Content and its code in the Embeds field. Leave **apply** unticked first: the run page lists every post and the heading each banner goes before.

- **Where they go** (`placeBanners`): before an H2, never in the intro or the first section, never before or after the closing sections (FAQ, where to start, conclusion, key takeaways, a closing "Want to…?" or "Ready to…?", sources), never right before a closing pitch with no list or subheadings, and never next to a section that already promotes Momos: a "See Momos in action" button or another promoting embed, a link to a product page or demo, or any mention of Momos. In a list of tools, at most one banner, between two reviews and two sections away from the Momos one. Banners are at least two sections apart. A post with no room is skipped and the run says so.
- Banners have no scripts, so they're in the page's HTML and sit in a shadow root. Images are the characters from momos.com/alfie and /rockie, served from framerusercontent.com.
- Running it again updates the banners' code (change a design in `scripts/banners.mjs` and run it on `all`) and never adds a second line. To move a banner, delete its line in Framer and run it again; to drop one, delete its line and remove it from `banners.json`.
- A post written from `posts/<slug>.html` is skipped: `npm run banners -- --files` puts its banners in the file and `posts/<slug>.embeds/`, and Blog write saves them.
- Translations are kept and marked **needs review**; translated pages show banners once their Content gets the lines. It never publishes.

## Featured images for the alternatives posts

`featured-images/images/<slug>.png` holds a 1200×628 featured image (exported at 2×) for each "alternatives" draft, in the Momos blog banner style: hand-drawn arrows, a review bubble and the competitor's logo in an ink circle. `featured-images/posts.json` lists each post with its tool, an optional industry (the Birdeye posts swap the red gear for an industry icon) and its alt text.

**Actions → Blog featured images → Run workflow**, with the post slugs or `all`. Leave **apply** unticked first: the run page lists which posts would get their image and which are skipped. Tick **apply** to upload the images and set each post's **Banner**. Only drafts with an empty Banner (or Framer's stock leaf placeholder) are changed, so a banner someone already chose, or a published post, is never touched. It never publishes.

To add or redo one, put the competitor's logo as a white `featured-images/logos/<tool>.mark.svg` (or `.mark.png`), add the post to `posts.json`, and render it: `node featured-images/render.cjs <slug>:<tool>[:<industry>]` (needs Python 3 with Pillow and Playwright's Chromium). Industries are the `assets/icon-<industry>.inner` files.

## Replacing embeds with text

Some older posts draw plain content, such as a numbered list, inside an embed. That's heavier than text, and the list's headings and words sit outside the post's own text. `replacements/<slug>/<ID>.html` holds the native HTML that takes the place of the post's `⟦embed:ID⟧` line, and `replacements/<slug>/embeds/<NEW>.html` any smaller embed it still needs, such as the table that followed a list. **Actions → Blog replace embeds** (posts `all`, or slugs) makes the swap.

- The old embed's code is removed from the Embeds field, unless a translation still shows it: then it stays until that translation is updated, and the run says so.
- A line that's already replaced is skipped, so running it again changes nothing. A post written from `posts/` is skipped: change its file.
- It checks the new HTML and its links, reads the posts back, marks Content translations **needs review**, and never publishes.

## Removing the old fields

Once the blog template has no old Section layers left (and is published), **Actions → Blog remove old fields** removes the **Section Title N** and **Section N** fields from the Blog collection. Leave **apply** unticked first: the run lists the fields and how many posts fill each, checks that the published template's code no longer refers to any of them, and writes every value (translations included) to the **blog-old-fields** download, kept 90 days. Then tick **apply** and type `DELETE`.

- It refuses if the published template still uses any of the fields, and never touches other fields (Content, Embeds, Migrated, title, slug, image…).
- Removing fields can't be undone in Framer. The backup is the way back. It never publishes.
- After this, `npm run migrate` and the dry run have nothing to read: they were for the move to Content.

## Rewriting tool reviews

The "best software" posts' tool reviews are rewritten from researched fact sheets. `tools/<tool>.json` holds one tool's facts (what it is, notable customers and dated updates, key features, pros, sourced cons, published plans and prices, and a G2 rating where one was checked, each with source URLs), shared by every post that reviews it. `reviews/<slug>/<NN>-<tool>.html` is the new review that replaces the post's section from its "NN. Tool" heading to the next heading; `meta.json` holds exact text fixes for fields and the rest of the post (e.g. "24 Best" → "18 Best"); `embeds/<ID>.html` replaces an embed's code. To add a tool, give `meta.json` an `"add": {"16": "RiseLocale"}` entry with a `16-riselocale.html` review, and use `"embedText": {"<ID>": [["from", "to"]]}` to add its row to the comparison table.

A review is written in one of two ways. **Freely** (every Momos section): any order and headings, 250 words or more, with the tool's website linked once. Or **with labels**: an intro that opens with the tool's name linked to its website, then **Key features** (4–6), **Pros** (3–6), **Cons** (2–5) and **Price and plans**, each label on its own line and each list item starting with a bold lead-in and a colon.

**Actions → Blog reviews** with the post slugs. Before saving, every review must keep its section's heading, images, embeds and links, link the website in its fact sheet, follow the labeled shape if it uses those labels, use no number missing from its fact sheet, and share no 8-word run with any other review on the blog (lead-ins and the price and plans don't count). It reads the posts back, marks translations **needs review**, and never publishes.

## After publishing

The migration is done: each post's Embeds field now holds its embeds' code, and is the copy to edit. `npm run embeds` and `npm run migrate` read the old template from the live site, so they stop working once the old Section frames are deleted from it.

## Drafts

Every script that saves posts keeps each post's **Draft** setting (`scripts/drafts.mjs`). Framer treats a saved post with no Draft setting as published, so before this fix a save that only changed a field also turned Draft off. After saving, the run stops if any post's Draft setting changed.

To turn Draft back on: **Actions → Blog drafts → Run workflow**, with the post slugs. Leave **apply** unticked first to see which posts would change. Tick **apply** to turn Draft on. Nothing else on the post changes, and it never publishes.

## Tool logos

BlogEmbeds puts a tool's logo before its numbered H2 ("2. Medallia") in every post, so posts need no change. `tool-logos.json` maps each tool's name, as in its heading, to its file in `tool-logos/` (a square PNG) and its site. To add or change one: add the file and the name, run **Actions → Blog setup** with "logos" and "apply" ticked, paste the `TOOL_LOGOS` block it prints into `framer/BlogEmbeds.tsx`, commit, and run **Blog setup** with only "apply" ticked. A tool without a logo shows its heading as before.

It also puts the logos in the posts' tables of tools, before each name that links to a heading, and gives those tables one look (`TABLE_CSS`). There, a tool without a logo gets a tile with its first letter. Other tables stay as they are.

## Daily release

The **Blog release** workflow runs every day at 13:07 UTC (8:07 in New York in winter). It takes the next `perDay` posts (now 2) in `release-queue.json` out of Draft, sets their Publish date to today, then publishes the site and deploys it to momos.com, so the posts go live. Posts already out of Draft are skipped. If that day's posts already left Draft, it only publishes again, so running it twice is safe. To change the order or the number a day, edit `release-queue.json`.

The deploy also puts live any other unpublished edits in Framer at that time. It is the only workflow that publishes. Run it by hand with "apply" unticked for a dry run; untick "publish" to only take the posts out of Draft.
