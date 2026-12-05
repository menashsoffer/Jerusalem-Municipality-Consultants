# AGENTS.md

Single source of truth for every AI coding assistant in this repo (Claude Code, Codex, Copilot, ...).
`CLAUDE.md` holds the binding coding rules and points here for the pipeline.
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

## Definition of done

1. `npm run check` passes. Python changes also pass the ruff commands above.
2. New behavior has a test next to the code. Every business rule and every RLS policy has a test; a
   fixed bug gets a failing test first.
3. Schema, RLS and database functions change only through a new SQL migration.
4. Never finish with a failing check, and never "fix" it by disabling a lint rule or skipping a test.
   After three failed fix rounds, stop and tell a human.

## Rules

Follow `CLAUDE.md` and `documentation/coding-standards-he.md` for all code.

- **Read the pitfalls first.** `documentation/factory/pitfalls-he.md` lists mistakes agents made here and
  the rule that prevents each. Read it before your first change. When you make a new mistake worth not
  repeating, add it there in the same PR.
- **Look before you build.** Before writing code, and again before opening a PR, search open and closed
  issues and PRs for the same work, and check recent commits on `main` in the files involved. Threads
  and the pipeline work in parallel. If the work is already done or claimed, say so and stop.
- **One issue per PR.** A PR covers one issue and changes nothing the work does not need. Moving or
  renaming code and changing behavior go in separate PRs, so a move reviews as a move. Open an issue
  for other bugs you find.
- **Report checks truthfully.** Say in the PR what ran and what did not. Never report a check that did
  not run as passed, and never present partial or placeholder behavior as done, in the PR or on screen.
- **Pull request description.** Fill in `.github/pull_request_template.md`.

### Protected files (the pipeline's trust boundary)

Do not change these unless the user explicitly asks: `.github/`, `.claude/`, `CODEOWNERS`, `.npmrc`,
`.gitmodules`. `package.json` and `package-lock.json` change only as a plan lists them; the owner
approves such a patch before any PR exists. See `documentation/factory/pipeline.md`.

## The pipeline

An issue goes in; a reviewed, human-approved pull request comes out. No agent can merge. Details:
`documentation/factory/pipeline.md` and `documentation/factory/agents.md`. The prompts in
`.github/prompts/` are authoritative for each pipeline step.
