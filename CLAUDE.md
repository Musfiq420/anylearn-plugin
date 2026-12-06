# AnyLearn Plugin: project context

@AGENTS.md

Read this first. It sums up everything decided and built so far, so a new session can carry on.

## Working with the owner
- The owner writes in Bengali (sometimes Banglish). Reply in Bengali. Code, comments, docs and the app UI are in English.
- The owner runs commands on Windows (D:\AnyLearn) and pushes to GitHub (Musfiq420/anylearn-plugin). Vercel deploys on push.
- Content rules the owner set. Do NOT add server-side lesson-quality rules: they were added once and the owner rejected them.
  - Long cards and several explain cards in a row are fine.
  - Diagrams are not mandatory on every card, but should be on almost every card.
  - The "Remember" note is only for when it's needed.
- Never put secrets in chat or in git. They live only in `.env.local` and in Vercel's environment variables. Never show a course's editToken to users.

## Product
AnyLearn Plugin is an MCP server (a ChatGPT app / Claude connector).
- The user describes what to learn and can attach a PDF, images or notes.
- The AI asks a few questions, then builds an interactive course (Brilliant-style interactivity plus Duolingo-style spaced repetition).
- The user gets a link with a thumbnail, plus an in-chat course card.
- Live at https://anylearn-plugin.vercel.app, MCP endpoint `/api/mcp`.
- This is a separate project from the older "AnyLearn" (D:\AnyLearn using API). They share only the Supabase project.

Brand: navy #1F3A8A, amber #FFB020, cream #FDF8EE. Fonts: Plus Jakarta Sans and Inter, self-hosted with @fontsource-variable.

## Stack
- Next.js 16 (App Router, `cacheComponents: true`, so dynamic params go inside `<Suspense>`), React 19, TypeScript.
- zod v4 as the single source of truth: `src/lib/schema.ts`.
- Spaced repetition with ts-fsrs. Learner progress is kept in localStorage (no accounts yet).
- MCP: mcp-handler plus @modelcontextprotocol/server v2, stateless Streamable HTTP. In-chat card through @modelcontextprotocol/ext-apps (MCP Apps).
- Supabase:
  - Postgres in schema `anylearn_plugin`, table `courses`, role `anylearn_plugin_app` with RLS. Accessed with postgres.js over the transaction pooler (port 6543) with `prepare: false`.
  - Storage bucket `anylearn-plugin` through its S3 API (aws4fetch), holding thumbnails and images.
- Thumbnails: harfbuzzjs shapes the text (correct Bangla, Arabic and Devanagari), then @resvg/resvg-js renders it.
- User images: sharp (resize to 1280px, WebP, strips EXIF).
- Vercel, region sin1.

## Code map
- `src/lib/schema.ts`: course format v1, the 9 card types, validation, `missingImages`.
- `src/lib/expr.ts`: safe formula parser for simulations (no eval).
- `src/lib/grading.ts`, `src/lib/srs.ts`, `src/lib/progress.ts`, `src/lib/i18n.ts` (all UI strings).
- `src/components/player/`: the course player.
  - Player, CourseHome, Runner, DoneScreen.
  - `Cards.tsx`: explain, mcq, fill, order.
  - `InteractiveCards.tsx`: true_false, multi, match, hotspot, simulate.
  - `Rich.tsx`: markdown, SVG figures, `CardImage`.
- `src/lib/server/`:
  - `mcp.ts`: SERVER_INSTRUCTIONS (how the AI should build courses) and the tools: create_course, add_lesson, add_image, publish_course, get_course.
  - `store.ts`: DB logic and validation errors returned to the AI.
  - `courseCard.ts`: the in-chat card HTML.
  - Also images.ts, thumbnail.ts, textpath.ts, storage.ts, db.ts.
- `src/app/`: landing page, `c/[id]` (course page), `api/mcp`, `api/thumbnail/[id]`.
- `src/content/*.json`: sample courses (photosynthesis-en/bn, water-cycle-ar).
- `supabase/migrations/0001_anylearn.sql`: already run on the real DB.
- `scripts/export-courses.mjs`: saves the newest courses to `courses-export.json` (gitignored). Run: `node scripts/export-courses.mjs [count]`.

## Status
| Phase | What | State |
|---|---|---|
| 1 | Course format and web player | Done |
| 2 | MCP server, Supabase DB and storage, thumbnails, Vercel | Done, deployed |
| 3 | In-chat course card (MCP Apps) | Done; not yet confirmed inside real ChatGPT/Claude |
| 6 | Interactive cards: true/false, select all, match, hotspot (tap the picture), slider simulation | Done; needs a real-chat test |
| 4 | Course follows attached material; user photos on cards via `add_image` (ChatGPT file params, ChatGPT only) | Done; needs a real ChatGPT test |
| 5 | Accounts and cross-device progress sync | Not started |
| 7 | Launch: ChatGPT app directory, Claude directory, maybe the anylearn.io domain | Not started |

Known issues seen in real chats:
- ChatGPT once produced no diagrams at all. Fixed with a rule: a lesson with explain cards needs at least one svg.
- Content tends to be mcq-heavy. Phase 6 instructions now push the other card types.

## Next steps
1. Review the newest courses. Run `node scripts/export-courses.mjs`, read `courses-export.json` and check per lesson:
   - card-type mix (are the interactive types used?);
   - diagrams on most cards;
   - simulation formulas and goals make sense;
   - hotspot targets land on the drawn shape;
   - images used when the user attached photos.
   Then improve SERVER_INSTRUCTIONS / tool descriptions in `mcp.ts`, or the validation messages in `store.ts`.
2. Confirm in real ChatGPT and Claude (after refreshing the connector) that:
   - the course card renders;
   - the new card types appear;
   - `add_image` receives files.
3. Phase 5 (accounts and sync), then Phase 7 (launch).

## Checks before handing work back
- `npx tsc --noEmit`, `npx eslint src`, `npx vitest run` (store tests need TEST_DATABASE_URL pointing at a local Postgres), `npm run build`.
- `predev`/`prebuild` copy the MCP Apps SDK to `public/mcp-app/sdk.js` (gitignored).
