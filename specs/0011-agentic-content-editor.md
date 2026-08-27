# Agentic content editor

## Status

Proposed

## Context

OpenSEO researches what to write and never helps write it. A user finds a
keyword gap in `saved`, confirms the opportunity in `search-performance`, sees
competitors outranking them in `domain` — and then leaves for Google Docs and
ChatGPT, where none of the project's research, voice, or memory follows them.

The pieces to close that loop already exist and are unused for this purpose:

- **`project_context_sections`** already stores a `writing_preferences` section
  (voice, banned words, topics to avoid) that nothing currently writes prose with.
- **`audit_pages`** already holds every crawled URL on the user's own site with
  `title`, `meta_description`, `word_count`, and `heading_order_json` — an
  internal-linking index nobody queries.
- **SAM** already proves the pattern: a Durable Object agent, OpenRouter via
  `buildChatAgentModel()`, MCP tools as agent tools, Autumn metering through
  `trackUsageCreditSpend()`, and a setup gate that hides the feature when no key
  is configured.
- **The MCP server** already exposes 44 research tools. It exposes nothing that
  produces an artifact.

There is no editor of any kind in the repo — no TipTap, ProseMirror, Yjs, Slate,
or Lexical dependency. This is a greenfield surface.

## Decision

A project-scoped **Content** surface: a TipTap editor with an agent that
researches with real SERP data, proposes an outline, and drafts the article
section by section, scored live against the SERP it researched.

Route: `/p/$projectId/content` (list) and `/p/$projectId/content/$articleId`
(editor). Named "Content" rather than "Articles" to leave room for landing
pages and meta assets later without a rename.

### Scope decisions

| Decision                | Choice                                        | Why                                                                                                                                                        |
| ----------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Collaboration           | Solo editing, multiplayer-ready storage       | Real-time co-editing is a 3–4 week Yjs/CRDT layer for a product whose users are overwhelmingly solo. The seam is designed in; the sync layer is not built. |
| Drafting                | Agentic: research → outline → draft           | An ungrounded one-shot draft is a worse ChatGPT. The grounding _is_ the product.                                                                           |
| First draft             | Streams live into the empty doc               | Nothing to diff against on an empty document.                                                                                                              |
| Edits to existing text  | Diff preview panel, apply or discard          | Keeps AI out of the doc without consent, with zero paid dependencies.                                                                                      |
| Source of truth         | ProseMirror JSON canonical, markdown mirrored | JSON is lossless and supports custom SEO nodes; markdown is what MCP agents and exports read.                                                              |
| History                 | Coalesced deltas + periodic snapshots         | "Every autosave" without unbounded D1 growth.                                                                                                              |
| Media                   | R2 uploads + AI generation via OpenRouter     | R2 is already bound; OpenRouter is already the gate and the meter. No new credential.                                                                      |
| Templates               | Typed, shaping the agent's outline            | A comparison article and a how-to have different skeletons; the agent should not rediscover that each time.                                                |
| Export                  | Markdown + HTML only                          | `.docx` requires either Tiptap Pro (commercial, incompatible with an MIT repo self-hosters fork) or a hand-built converter. Neither earns its place in v1. |
| MCP                     | Full CRUD                                     | External agents producing artifacts that land in the app is the repo's whole thesis.                                                                       |
| No `OPENROUTER_API_KEY` | Editor works; only AI is hidden               | The editor, history, SEO panel and export need no model. Hiding a working MIT editor from self-hosters without a key would be a cost with no benefit.      |

### Data model

Dual-dialect per convention: `src/db/content.schema.ts` mirrored in
`src/db/pg/content.schema.ts`, covered by `schema-parity.test.ts`, generated
with `pnpm db:generate` for both dialects.

```
articles
  id             text PK
  project_id     FK → projects (cascade)
  type           text        -- "blog" | "listicle" | "comparison" | "how_to"
                             --  | "product" | "glossary"
  status         text        -- "draft" | "in_review" | "published"
  title          text
  doc_json       text        -- canonical ProseMirror doc
  body_markdown  text        -- mirrored on every save; MCP + export read this
  meta_title     text?
  meta_description text?
  published_url  text?
  word_count     integer     -- denormalized for the list view's sort
  created_at, updated_at  text
  created_by, updated_by  text  -- "user" | "agent" | "mcp"
  INDEX (project_id, updated_at)

article_target_keywords         -- explicit relationship, not a JSON column
  article_id       FK → articles (cascade)
  keyword          text
  saved_keyword_id FK → saved_keywords (set null)  -- when it came from `saved`
  is_primary       integer(boolean)
  PK (article_id, keyword)

article_revisions               -- the "full history"
  id           text PK
  article_id   FK → articles (cascade)
  seq          integer          -- monotonic per article
  kind         text             -- "delta" | "snapshot"
  payload      text             -- ProseMirror Step[] JSON, or a full doc
  author       text             -- "user" | "agent" | "mcp"
  label        text?            -- set for named + pre-AI-run checkpoints
  created_at   text
  UNIQUE (article_id, seq)

article_media
  id           text PK
  article_id   FK → articles (cascade)
  r2_key       text
  mime, width, height
  alt          text             -- required before publish; the SEO panel checks
  source       text             -- "upload" | "ai"
  prompt       text?            -- provenance for AI-generated images
  created_at   text

article_agent_runs              -- cost estimate, provenance, research log source
  id           text PK
  article_id   FK → articles (cascade)
  phase        text             -- "research" | "outline" | "draft" | "edit"
  status       text             -- "running" | "done" | "error" | "cancelled"
  credits_estimated  integer
  credits_spent      integer
  model        text
  created_at, completed_at  text
```

`doc_json` and `payload` are document blobs, not relational data hidden in
text — the normalization rule in `AGENTS.md` is satisfied by keeping keywords,
media, and runs in their own tables rather than stuffing them into the doc row.

### History: coalescing

Revisions store **ProseMirror `Step` JSON**, which is already the editor's
native delta format — and is also the thing a future Yjs layer would replace,
so this choice serves the multiplayer seam too.

- Autosave debounced at ~800ms.
- Steps landing within a **5-minute window from the same author** append to the
  open revision rather than creating a new one. A different author, or an AI
  run boundary, closes the window immediately.
- Every **50th** revision writes `kind: "snapshot"` with the full doc.
- Restore = load nearest preceding snapshot, replay deltas forward.
- Before any agent write, force a labelled checkpoint so one click reverts it.

Bounded: a heavily-edited 2,000-word article lands around 40–60 revision rows a
day rather than one per keystroke burst.

### The agent

`ArticleAgent` — one Durable Object per article, exported from `src/server.ts`
alongside `SamChatAgent`, bound in `wrangler.jsonc` and `alchemy.run.ts`. Its
transcript is that article's working history; the pending outline lives in DO
storage, not D1, because it is transient until approved.

It **shares SAM's foundation**: `buildSamSystemPrompt` composition, `samSkills`,
and the read-only `project_context` block, so voice and memory stay identical
across surfaces. It adds a document-scoped preamble and its own tools.

Phases:

1. **Research** — `get_serp_results`, `get_ranked_keywords`,
   `find_serp_competitors`, `get_keyword_metrics` against the target keyword.
   Checks `project_research_log` first; if the same question was answered inside
   30 days it reuses that conclusion rather than re-spending credits, exactly as
   SAM's prompt already requires.
2. **Outline** — proposes an H2/H3 skeleton shaped by the article `type` and by
   headings competitors rank with. Rendered as an approval card; the user edits
   or accepts before a single paid drafting token is spent.
3. **Draft** — writes section by section, streaming into the editor live.
   Cancellable mid-run; already-written sections stay.
4. **Edit** — selection-scoped requests ("tighten this", "add a stat here")
   draft off-document and return a diff for apply/discard.

Cost is estimated before phase 1 and shown as a confirmation
(`credits_estimated` on `article_agent_runs`), mirroring
`estimate_rank_tracker_cost`. Spend is recorded with `trackUsageCreditSpend()`
and gated by `checkUsageCreditsDepleted()`.

### SEO panel

A `ContentScoreService` computing a deterministic, unit-testable score from the
doc plus cached research. No model call — a model cannot be regression-tested.

- Target keyword in H1, `<title>`, first 100 words, and URL slug.
- Word count against the SERP average pulled during research.
- H2s that ranking competitors share and this draft lacks.
- **Internal links** from `audit_pages` for the project's domain, matched on
  title/heading overlap with the current section. Degrades to "run a site audit
  to enable" when no crawl exists.
- Images missing `alt`.
- Meta title/description length, with a generator button.

### MCP tools

Registered in `src/server/mcp/server.ts` following the existing pattern:

```
list_articles      ({ projectId, status? })
create_article     ({ projectId, type, targetKeyword?, title? })
get_article        ({ articleId })            -> body_markdown + score
update_article     ({ articleId, markdown })  -> full replace, checkpointed
apply_article_edit ({ articleId, find, replace })  -> scoped edit
get_content_score  ({ articleId })
```

Writes arrive as `updated_by: "mcp"` and force a labelled checkpoint, so an
agent edit from Claude Code is as revertible as an in-app one. Markdown is the
interface — agents never touch ProseMirror JSON.

### Entry points

- `saved` → "Write article" on a keyword row.
- `search-performance` → high-impression / low-CTR query.
- `rank-tracking` → keyword sitting in positions 8–20.
- `domain` → competitor page with no equivalent of ours.
- Blank document from the Content list.
- `create_article` over MCP.

Each seeds `article_target_keywords` and the agent's opening research brief.

### Memory writeback

On publish: append a `project_research_log` entry (`"Article: <keyword>.
Targeted N competitor gaps. Verdict: <published_url>"`) and offer to add the URL
to `project_key_pages`. Offer, not automatic — key pages are a curated
shortlist, and silently growing it degrades every agent that reads it.

### Dependencies

All MIT: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, plus `link`,
`image`, `table`, `placeholder`, `character-count`, `typography`. Markdown
conversion via `prosemirror-markdown`. No Tiptap Pro extension is used, so no
commercial license enters an MIT repo.

Note `pnpm-workspace.yaml` sets `minimumReleaseAge: 11520` (8 days) — freshly
published TipTap versions will be refused by the installer and need either a
wait or an explicit exclude entry.

## Delivery phases

1. **Editor shell** — schema + migrations both dialects, list route, editor
   route, TipTap with autosave, markdown mirror, export. No AI. Independently
   useful and independently shippable.
2. **History** — revisions, coalescing, snapshot cadence, restore UI.
3. **Agent** — `ArticleAgent` DO, research/outline/draft, live streaming, cost
   estimate, billing wiring, setup gate.
4. **SEO panel** — `ContentScoreService`, internal linking from `audit_pages`.
5. **Diff edits** — selection-scoped edit requests and the diff panel.
6. **MCP tools** — CRUD surface.
7. **Media** — R2 upload pipeline, then AI generation.

Phases 1–2 ship without an OpenRouter key existing at all, which de-risks the
whole feature: if the agent work slips, a working editor still landed.

## Consequences

- **Self-hosters without an OpenRouter key get the whole editor**, minus
  drafting. The Content surface, version history, the SEO panel, internal link
  suggestions and export need no model at all; only the "Draft with SAM"
  control is hidden, so no button is offered that cannot do anything. This
  reverses an earlier decision to follow SAM and hide the feature outright —
  SAM without a key has nothing to show, whereas this editor has almost
  everything.
- **AI image generation adds a moderation surface** the repo has never had.
  User prompts reach an image model and the output is served, unauthenticated,
  from the project's own R2 bucket. What this does about it: the prompt is
  stored with the image (`article_media.prompt`) so any picture is traceable to
  what asked for it, and a provider policy refusal is reported as the user's to
  fix rather than as an outage. What it does NOT do: filter prompts itself. The
  upstream model's own safety layer is the only content control, so an operator
  running a permissive model has none. Documented for self-hosters in
  `SELF_HOSTING_CLOUDFLARE_OPERATIONS.md`.
- **`body_markdown` is a derived column and can drift.** It is regenerated on
  every save inside the same transaction as `doc_json`; a parity test should
  assert round-tripping, and any code path writing one without the other is a
  bug.
- **Restore correctness depends on step replay.** A corrupt or partially-written
  delta breaks every restore after it. Snapshots every 50 revisions bound the
  blast radius; the restore path needs a test that replays a real step sequence.
- **A fifth Durable Object class** joins onboarding, SAM, and audit scratchpad,
  each with its own lifecycle and hibernation behaviour to reason about.
- Drafting is minutes, not seconds. The UI must make an in-progress run
  legible, resumable after a page reload, and cancellable — the DO holds run
  state so a refresh reattaches rather than restarting.

## Open questions

- Does an article belong to a project only, or should it be shareable across
  projects in one workspace?
- Should the outline approval step be skippable for users who trust it, or is
  the credit-spend gate worth the friction every time?
- Publishing sets `published_url` manually in v1. Does a "check if this URL is
  live" verification belong here, or does it wait for the CMS integration?
- Does the SEO score belong in the MCP surface as a first-class tool, or is it
  only meaningful next to the editor?
