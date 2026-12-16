import "server-only";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { COURSE_CARD_URI, courseCardHtml } from "./courseCard";
import { hasDatabase } from "./db";
import { siteUrl } from "./site";
import { reviewLesson } from "../lessonReview";
import {
  AddImageFromUrlInput,
  AddImageInput,
  addImage,
  addImageFromUrl,
  AddLessonInput,
  addLesson,
  CreateCourseInput,
  createCourse,
  GetCourseInput,
  getCourseForTool,
  PublishInput,
  publishCourse,
  ToolError,
} from "./store";

/**
 * The AnyLearn MCP server: the tools the user's ChatGPT or Claude calls to
 * build a course. The AI writes the content; AnyLearn validates, stores and
 * hosts it.
 */

export const SERVER_INSTRUCTIONS = `Build a hands-on, visual course, not a summary. Ask level, lessons (5–8), minutes and language first. Lessons: 6–10 cards, ≥half questions, ≥3 card types incl. a hands-on one. Explain bodies use ≥2 rich formats (heading, callout, table, list, highlight, code; bold alone isn't enough). Every explain card needs its own subject-specific SVG or saved image — never a row of labeled boxes; never reuse an SVG; animate processes. In ChatGPT generate realistic images for real-world subjects and save with add_image. Notes only when useful.

Plan each lesson: one big idea, one misconception, a concrete real-world hook, and an explain → practice → transfer sequence. Use the course language consistently everywhere, including SVG and slider labels.

If the user attached material (book, slides, notes, photos):
- Build from it, in its order, covering all of it or the part requested; pass its name as sourceName.
- Use its terms, examples and numbers; put "source" on cards (e.g. "p. 12").
- Redraw its figures as detailed SVG or a saved image; use add_image for photos/figures worth showing as-is.

Tool flow:
1. create_course with title and lesson outline. Keep courseId and editToken private and pass them to every later call.
2. For each lesson, call add_lesson. The tool validates every card and its reply includes a design check — fix its warnings with another add_lesson before publishing.
3. publish_course only after auditing every lesson against the standard above. Then give the user the link and mention sharing and automatic reviews.

Cards and teaching:
- Mix card types: explain, mcq, true_false, multi, fill (optional word bank), order, match (3–6 pairs), hotspot (tap the right spot on an SVG), simulate (1–3 sliders, live formulas, optional graph, goal). At least one question per lesson must transfer the idea to a new example, and one must target the planned misconception. Wrong options must be plausible mistakes, never absurd or unrelated. Every question needs a short "explanation" saying why.
- Use simulate wherever the topic has a quantity or cause → effect. Make the goal require understanding the relationship, not just dragging to an extreme. Check formulas and units with sample values; the goal must not be met at the defaults.
- "note" is optional: a crisp, surprising takeaway, not a repeat of the body, and not on every explain card.
- Don't make every question mcq; avoid repeated facts, definitions-only rounds and "all of the above" shortcuts.

Visuals:
- SVG is best for structures, processes, charts, geometry and anything labelled. Draw the actual subject — for example a real cell with membrane, chromosomes and spindle fibres, a leaf with veins, a circuit with components — not a generic row of rounded rectangles with labels. Use layered shapes, arrows, annotations, a legend, gradients and the course colours. ViewBox about 360 wide, labels 14–20px in the course language, up to about 8 labels. No JavaScript, external images or external fonts.
- Animate processes, cycles and motion with SMIL (<animate>, <animateTransform>) or CSS @keyframes in a <style> block, with a subtle loop and a @media (prefers-reduced-motion: reduce) rule. Never reuse one SVG on two cards; each card needs its own.
- Images (ChatGPT only): when the subject is realistic — cells, organisms, anatomy, landscapes, historical scenes, objects — generate illustrations with your image tool and include at least one in the course, even if the user didn't ask for images. Keep text out of the image. You MUST save each one with add_image (file) or add_image_from_url (URL) and set "image": "<imageId>" on an explain, mcq, true_false or multi card. Never use web images or invent URLs; if you genuinely have no image tool or cannot save the image, use a detailed SVG. Claude cannot generate images: use SVG.

If a tool returns an error, fix the problem it describes and call it again.`;

type Result = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

const ok = (text: string, data: Record<string, unknown>): Result => ({
  content: [{ type: "text", text }],
  structuredContent: data,
});

async function run(fn: () => Promise<Result>): Promise<Result> {
  if (!hasDatabase()) {
    return { isError: true, content: [{ type: "text", text: "AnyLearn's database isn't configured on this server yet." }] };
  }
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ToolError) return { isError: true, content: [{ type: "text", text: err.message }] };
    console.error("AnyLearn tool error", err);
    return { isError: true, content: [{ type: "text", text: "AnyLearn hit an unexpected error. Try again in a moment." }] };
  }
}

export function registerTools(server: McpServer) {
  server.registerTool(
    "create_course",
    {
      title: "Create an AnyLearn course",
      description:
        "Start a new course (as a draft) with a title and lesson outline. Returns courseId and editToken; then add each lesson with add_lesson and finish with publish_course. Ask the user about level, length and language first, and plan each lesson as guided practice (big idea, misconception, concrete hook, practice sequence), not a summary.",
      inputSchema: CreateCourseInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (input) =>
      run(async () => {
        const r = await createCourse(input);
        const outline = r.lessons.map((l) => `${l.id} (${l.title})`).join(", ");
        return ok(
          `Draft course created.\ncourseId: ${r.courseId}\neditToken: ${r.editToken} (keep private)\nNext: call add_lesson for each lesson: ${outline}. Then call publish_course.`,
          r,
        );
      }),
  );

  server.registerTool(
    "add_lesson",
    {
      title: "Add a lesson",
      description:
        "Add or replace one lesson's cards. Use a lessonId from the outline (or a new id plus a title to append a lesson). Cards: explain, mcq, true_false, multi, fill, order, match, hotspot (tap the right spot on an svg), simulate (sliders + live formulas + graph). Build practice, not a summary: 6–10 cards, at least half graded questions, at least 3 card types and one hands-on type (match, order, hotspot, simulate, multi, fill) where it fits. Include one transfer question and one misconception-buster; wrong options must be plausible mistakes; explanations must say why. Explain bodies must be richly formatted (at least two of ## heading, > callout, ==highlight==, lists, tables, code) — bold alone is not enough. Each explain card gets its own detailed \"svg\" of that card's real subject, or a saved image when a realistic picture does the job better; never a generic row of labeled boxes; animate processes with SMIL/CSS, never JavaScript or external assets, and never reuse an svg. Use add_image / add_image_from_url first and put the returned id in the card's \"image\" field. A lesson with explanations but no visual at all is rejected. Use a \"note\" only for a real takeaway and not on every card. Check simulation formulas/units and make the goal non-trivial at the defaults. Returns which lessons are still empty and a design check — fix warnings with another add_lesson before publishing.",
      inputSchema: AddLessonInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    (input) =>
      run(async () => {
        const r = await addLesson(input);
        const next = r.readyToPublish
          ? r.status === "published"
            ? `All lessons have cards. The course is live and already shows this change: ${r.url}`
            : "All lessons have cards. Call publish_course."
          : `Still empty: ${r.emptyLessons.join(", ")}.`;
        const issues = reviewLesson(input.cards);
        const check = issues.length
          ? ` Design check (fix before publishing, then call add_lesson again): ${issues.join(" ")}`
          : "";
        return ok(
          `Saved lesson "${input.lessonId}" (${input.cards.length} cards). ${r.lessonsWithCards}/${r.lessonsTotal} lessons done. ${next}${check}`,
          r,
        );
      }),
  );

  server.registerTool(
    "add_image",
    {
      title: "Add an image from this chat",
      description:
        "ChatGPT only: store an image from this chat so cards can show it. Use it for (1) photos, scans and figures the user attached and (2) images you generated with ChatGPT's image tool when a realistic illustration teaches better than an SVG. Pass the image as the \"image\" file parameter and a short alt text. Returns an imageId to put in a card's \"image\" field (explain, mcq, true_false, multi). If the image is only available as a URL, use add_image_from_url. Never use images from the web or invent URLs; use a detailed svg diagram instead.",
      inputSchema: AddImageInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      _meta: { "openai/fileParams": ["image"] },
    },
    (input) =>
      run(async () => {
        const r = await addImage(input);
        return ok(
          `Picture saved as ${r.imageId} (${r.width}×${r.height}). Use "image": "${r.imageId}" on an explain, mcq, true_false or multi card in add_lesson.`,
          r,
        );
      }),
  );

  server.registerTool(
    "add_image_from_url",
    {
      title: "Add a ChatGPT-generated image from its URL",
      description:
        "ChatGPT only fallback: store an image from this conversation when you only have its https URL (for example an image you just generated with the image tool). Only ChatGPT/OpenAI-hosted images are accepted. Pass the URL as \"url\" and a short alt text. Returns an imageId to put in a card's \"image\" field (explain, mcq, true_false, multi). Never pass web images or invent a URL; if the image can't be saved, use a detailed svg diagram.",
      inputSchema: AddImageFromUrlInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (input) =>
      run(async () => {
        const r = await addImageFromUrl(input);
        return ok(
          `Picture saved as ${r.imageId} (${r.width}×${r.height}). Use "image": "${r.imageId}" on an explain, mcq, true_false or multi card in add_lesson.`,
          r,
        );
      }),
  );

  // publish_course also shows the course card (an MCP App) in hosts that support it.
  registerAppTool(
    server,
    "publish_course",
    {
      title: "Publish the course",
      description:
        "Publish a course once every lesson has cards. First audit each lesson against the design rules (card variety, practice ratio, plausible distractors, rich formatted bodies, detailed unique diagrams, correct simulations) and fix failures with add_lesson. Shows the user a course card with an Open button, and returns the shareable link and thumbnail URL. Can be called again after edits to refresh the thumbnail.",
      inputSchema: PublishInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: { ui: { resourceUri: COURSE_CARD_URI } },
    },
    (input) =>
      run(async () => {
        const r = await publishCourse(input);
        return ok(
          `Published "${r.title}": ${r.lessons} lessons, ${r.cards} cards.\nLink: ${r.url}\nThumbnail: ${r.thumbnailUrl}\nA course card with an Open button is shown to the user where supported; still give them the link in your reply.`,
          r as unknown as Record<string, unknown>,
        );
      }),
  );

  registerAppResource(
    server,
    "AnyLearn course card",
    COURSE_CARD_URI,
    { description: "Shows a published course with its thumbnail and an Open course button." },
    async () => {
      const site = siteUrl();
      const domains = [site, process.env.SUPABASE_URL?.replace(/\/$/, "")].filter((d): d is string => Boolean(d));
      return {
        contents: [
          {
            uri: COURSE_CARD_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: courseCardHtml(site),
            _meta: { ui: { csp: { resourceDomains: domains }, prefersBorder: false } },
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_course",
    {
      title: "Get a course",
      description: "Load a course's full content and build progress, e.g. to continue building it or to edit a lesson later.",
      inputSchema: GetCourseInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      run(async () => {
        const r = await getCourseForTool(input);
        return ok(
          `Course "${r.course.title}" (${r.status}). ${r.progress.lessonsWithCards}/${r.progress.lessonsTotal} lessons have cards.${r.url ? ` Link: ${r.url}` : ""}\n${JSON.stringify(r.course)}`,
          r as unknown as Record<string, unknown>,
        );
      }),
  );
}
