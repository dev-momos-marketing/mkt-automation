# mkt-automation

Momos marketing automation. `blog-migration/` holds the scripts and GitHub Actions workflows for the momos.com blog in Framer (see its README.md); `lead-routing/` is separate.

- Never call `framer.publish()` or `framer.deploy()`, and never delete CMS items from a script. A person publishes in Framer. The one exception is the daily Blog release workflow (`blog-release.yml`), which publishes and deploys after taking the next queued posts out of Draft.
- Scripts that write to Framer run from the GitHub Actions workflows (the `FRAMER_API_KEY` secret is there), as a dry run first. Never ask for the API key in chat.
- When writing or editing a blog post, follow the `blog-writing` skill (`.claude/skills/blog-writing/SKILL.md`): posts live in `blog-migration/posts/<slug>.html`, every number has a named source, and the Blog write workflow saves them.
- Before committing changes in `blog-migration/`: `npm test` there.

## How to code (Karpathy rules)

These four rules come from Andrej Karpathy's notes on where AI coding agents go wrong. They apply to every code change in this repo. When another rule in this file is more specific, follow that one.

### 1. Think before coding
- Read the code you're about to change, and the code that calls it, before you edit anything.
- If a request could mean more than one thing, say what you're assuming. If a wrong guess would be costly, ask first.
- If you see a simpler way to reach the goal, say so before you build the harder one.

### 2. Simplicity first
- Write the least code that solves the problem. Skip options, layers and "just in case" code that nobody asked for.
- If 200 lines could be 50, rewrite it, so the next person has less to read.

### 3. Surgical changes
- Touch only what the task needs. Don't reformat or rename nearby code, so the diff stays easy to review.
- Match the style the file already uses.
- Remove only the dead code your own change created. Mention other dead code in your summary instead of deleting it.

### 4. Goal-driven execution
- Turn each task into a check you can run. For a bug, write a test that fails first, then make it pass.
- For work with several steps, write a short plan with a check for each step.
- Before you say you're done, run the checks and report what passed and what didn't.
