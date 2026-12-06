# AGENTS.md

Single source of truth for every AI coding assistant in this repo (Claude Code, Codex, Copilot, ...).
`CLAUDE.md` only imports this file.
Humans: see `README.md` and `documentation/`.

## This project

- **What:** an internal tool for finding suppliers in the Jerusalem municipality consultant pools and
  checking the procurement route under the municipalities regulations (tenders). See `README.md`.
- **Language/direction:** Hebrew, RTL. Code, identifiers, comments and commit messages are English.
- **Stack:** Supabase (SQL migrations, RLS, Edge Functions), React + Vite site in `web/`, TypeScript,
  Python extraction scripts in `scripts/`, npm, Node 22, Playwright.

## Screen map (read before touching a screen)

`documentation/screen-map/screen-map.json` has one record per screen: path, title, who may open it,
page file and folder, fixed links to other screens, `rpc(...)` and `api` calls, browser and unit
tests, governing spec, and (for screens the screen checks open) every heading, button, link and
field by role and accessible name, per device. Use it to find the files and the `getByRole`
locators instead of guessing. It is generated; never edit it by hand. Spec:
`documentation/screen-map-spec-he.md`.

- Changed a route, link, server call or test: `npm run screen-map` (`npm run check` fails if stale).
- Changed what a checked screen shows: `npm run e2e:screens:update`, then `npm run screen-map`.

## Commands

| Task | Command |
| ---- | ------- |
| **Check (required before finishing)** | `npm run check` |
| Format | `npm run format` |
| Site dev server | `npm run dev:web` |
| Browser tests (needs local Supabase) | `npm run e2e` |
| Rebuild the screen map | `npm run screen-map` |
| Pipeline script tests | `npm run test:pipeline` |
| Python | `ruff format --check . && ruff check .` |

## How to read the rules

Rules are numbered so a PR or review can cite them ("rule 7"). **Must** marks a safety, data or
irreversible-step limit. **Should** marks the normal way: if you depart from it, say so and why in
the PR. Details live in the documents the rules link; the binding code rules are in
`documentation/coding-standards-he.md`. Keep this file under 8 KB: a rule that only some tasks need
goes into a linked document.

## Before a task, read

| Task | Read first |
| --- | --- |
| Any change | `documentation/factory/pitfalls-he.md`, then `documentation/factory/where-to-add-he.md` |
| Any code | `documentation/coding-standards-he.md` |
| A screen or UI component | the screen map above, `DESIGN.md`, `.claude/skills/README.md` |
| A migration, RLS or a database function | `documentation/database-he.md` |
| A route in the `api` server layer | `documentation/server-layer-guide-he.md` |
| The site assistant | `documentation/site-assistant-spec-he.md` |
| Tests | section 6 of the coding standards |

## Rules

1. **Architecture (must).** Supabase is the core. Schema, RLS and database functions change only
   through a new SQL migration. Authorization is enforced in the database, never only in the browser.
2. **Languages (must).** TypeScript for the engine, Edge Functions and the site; Python only for the
   PDF/Excel extraction scripts in `scripts/`. Strict TypeScript that Node and Deno run directly: no
   `enum`, no `any`, `.ts` import extensions, `import type` for types, dates as `YYYY-MM-DD` strings.
3. **Limits (should).** 100-char lines, 300-line files, 50-line functions, complexity 10, depth 3,
   3 params. Code, comments and commit messages in English; user-facing text and `documentation/`
   in Hebrew. Do not extend the legacy files in section 10 of the coding standards.
4. **Tests (must).** New behavior has a test next to the code. Every business rule and every RLS
   policy has a test; a fixed bug gets a failing test first. Never delete, weaken or skip a test, or
   disable a lint rule, to make a check pass.
5. **Done (must).** `npm run check` passes; Python changes also pass the ruff commands above. After
   three failed fix rounds on the same check, stop and tell a human. An open "main אדום" issue
   (CI failed on `main`) is fixed before any other work. Do not update a PR branch with `main` just
   because it is behind; only for a real conflict.
6. **Report checks truthfully (must).** Say in the PR what ran and what did not. Never report a
   check that did not run as passed, and never present partial or placeholder behavior as done, in
   the PR or on screen.
7. **Look before you build (should).** Before writing code, and again before opening a PR, search
   open and closed issues and PRs for the same work, and check recent commits on `main` in the files
   involved. Threads and the pipeline work in parallel. If the work is done or claimed, say so and
   stop.
8. **One issue per PR (should).** A PR changes nothing its issue does not need. Moving or renaming
   code and changing behavior go in separate PRs, so a move reviews as a move. Open an issue for other
   bugs you find. Fill in `.github/pull_request_template.md`.
9. **Pitfalls (should).** When you make a mistake worth not repeating, add it to
   `documentation/factory/pitfalls-he.md` in the PR that fixes it.
10. **Handoff (should).** At the end of each stage of a multi-stage task, comment on its issue:
    where things stand, what comes next, and traps to avoid (dead ends, slow or misleading paths).
    Write it for a stranger who picks the work up next.
11. **Skills.** Which skill to use for which task: `.claude/skills/README.md`.

### Protected files (the pipeline's trust boundary, must)

Do not change these unless the user explicitly asks: `.github/`, `.claude/`, `CODEOWNERS`, `.npmrc`,
`.gitmodules`. `package.json`, `package-lock.json` and the check configs (`eslint.config.mjs`,
`.prettierrc.json`, `tsconfig*.json`, `vitest.config.mjs`, `scripts/coverage/scope.json`) change
only as a plan lists them; the owner approves such a patch before any PR exists. See `documentation/factory/pipeline.md`.

## The pipeline

An issue goes in; a reviewed, human-approved pull request comes out. No agent can merge. Details:
`documentation/factory/pipeline.md` and `documentation/factory/agents.md`. The prompts in
`.github/prompts/` are authoritative for each pipeline step.
