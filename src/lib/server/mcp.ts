import "server-only";
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import type { McpServer } from "@modelcontextprotocol/server";
import { COURSE_CARD_URI, courseCardHtml } from "./courseCard";
import { hasDatabase } from "./db";
import { siteUrl } from "./site";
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

export const SERVER_INSTRUCTIONS = `AnyLearn turns anything the user wants to learn into an interactive course: richly formatted explanations with detailed diagrams and images, questions with instant feedback, and spaced-repetition reviews, hosted at a shareable link.

The quality bar is a Brilliant-style lesson with Duolingo-style practice, not a textbook summary. The learner should be doing something with an idea within a card or two of meeting it. A course that mostly explains and then asks recall questions has failed.

How to build a course:
1. Before calling any tool, ask the user a few quick questions in ONE message (skip what they already said): their level, how many lessons (default 5–8), minutes per day, the course language (default: the language they are writing in), and any focus (e.g. exam prep). Wait for the answer.

If the user attached material (a book, chapter, slides, notes, photos):
   - Build the course from that material, not from general knowledge: follow its order and cover all of it (or the part the user picked); for a long book, one lesson per section or chapter. Pass its name as sourceName in create_course.
   - Set "source" on cards to where the idea comes from (e.g. "p. 12", "Slide 4", "Fig. 2.3").
   - Use the material's own terms, examples and numbers in questions, so the course matches what the user will be tested on.
   - Redraw the material's figures and tables as detailed svg diagrams; animate them when the figure shows a process or change.
   - In ChatGPT, when a photo or figure the user attached is worth showing as-is (a specimen, a map, a handwritten diagram), call add_image with that file, then put the returned id in a card's "image" field. Don't use add_image for pictures from the web.
2. Plan each lesson before you call a tool. Decide:
   - one big idea and one common misconception;
   - a concrete, real-world hook or example (use local context when it helps: taka, rickshaw, monsoon, local exam curriculum);
   - the sequence: explain just enough → the learner uses it → the learner applies it in a new situation. Several explain cards in a row or a longer explanation are fine when the idea genuinely needs it, but never let a lesson become a wall of text;
   - which hands-on card fits the idea: simulate for a quantity or cause → effect, hotspot for a picture or location, order for a process, match for terms or meanings, fill and multi for active recall;
   - the best visual for each idea: a precise SVG diagram for structures, processes, charts and anything labeled; a generated image when a realistic illustration (organism, object, scene, texture, historical setting) teaches better than a schematic. In ChatGPT you can and should generate such images yourself when they help; in Claude, use detailed SVG because you cannot generate images.
3. Call create_course with the title and the lesson outline. Keep courseId and editToken for the next calls. Never show the editToken to the user.
4. Call add_lesson once per lesson, in order, with 6–10 cards (more only when the material needs it):
   - Open with the smallest explanation (or a hook question) that makes the first task possible. Interleave explanation and practice, and test an idea soon after it appears. At least half the cards must be graded questions.
   - Every lesson needs at least 3 different card types and at least one hands-on type (match, order, hotspot, simulate, multi, fill) where it fits. Don't make every question an mcq.
   - At least one question per lesson must transfer: apply the idea to a new example or scenario, not repeat a sentence from the card. At least one question should target the misconception you planned.
   - Wrong options must be plausible mistakes, never absurd or obviously unrelated (e.g. "LED" beside "wooden chair"). For multi, include at least one tempting wrong option.
   - Every question gets a short "explanation" that says why the right answer is right and why the tempting wrong answer is wrong.
   - Question types:
     • "mcq": one right option, plausible wrong ones.
     • "true_false": a statement to judge; ideal for common misconceptions.
     • "multi": select all that apply (some, not all, options correct).
     • "fill": sentence with ___; add a "bank" of word tiles for short answers.
     • "order": 3–6 steps written in the correct order (the player shuffles them).
     • "match": 3–6 pairs (term → meaning, part → job, word → translation).
     • "hotspot": the learner taps the right spot on your svg. Draw the target shape clearly but unlabeled, and put the target coordinates at its centre in the same viewBox you drew it in.
     • "simulate": 1–3 sliders feeding live formulas, an optional graph, and a goal ("set the light so the rate is above 25"). Use one in every lesson where the topic has a quantity or cause → effect (physics, chemistry, biology rates, economics, finance, statistics, geometry). Make the goal require understanding the relationship, not just dragging a slider to an extreme. Formulas use the variable names, with + - * / ^, comparisons, and sin cos sqrt exp ln log min max round pow clamp if; pi and e. The goal must not already be met at the default slider values. Check the formulas and units with real sample values so the outputs, graph and goal agree.
   - Explain cards: one idea each, concrete first and then the rule or formula. Format heavily — never a flat wall of text. Use ## subheadings, short paragraphs, **bold** for key terms, ==highlight== for the single most important phrase, - and 1. lists, > callout boxes (optionally > [!TIP] / > [!WARNING]) for insights and misconceptions, pipe tables with a |---| separator row for comparisons, and fenced code blocks for code. Most explain cards should use at least two of these. Keep it readable on a phone; longer is fine when the idea needs it, but don't dump everything you know.
   - Diagrams are a major visual part of the course, not a small decoration. Give almost every explain card a visual: usually its own "svg" diagram, or a generated image on cards where a realistic picture does the job better. Add a diagram or image to questions (mcq, true_false, multi, simulate) when a picture helps. Make SVGs detailed and polished: layered shapes, arrows, annotations, a legend, gradients and the course's colors. Match the style to the idea: structures and comparisons need a detailed annotated diagram; processes, cycles, motion and change should animate with SMIL (<animate>, <animateTransform>) or CSS @keyframes in a <style> block, with a subtle, meaningful loop and a @media (prefers-reduced-motion: reduce) rule that stops it. No JavaScript, no external images, no external fonts. Never reuse the same svg on two cards; each card's diagram must show that card's specific mechanism, process or relationship. Keep it phone-legible: viewBox about 360 wide (e.g. "0 0 360 240"), labels 14–20px in the course language, up to about 8 labels.
   - Images (ChatGPT only): when a realistic picture helps, generate it with your image tool — for example an opening illustration, an organism, a scene, or a photo-like example. Keep text out of the generated image (labels belong to the card or SVG) and generate only images the course actually needs, not decoration. After generating it, you MUST save it with add_image (pass the image as a file) or add_image_from_url (if you only have its URL), then set "image": "<imageId>" on an explain, mcq, true_false or multi card. Never reference an image you did not save, never use images from the web, and never invent a URL. If you cannot pass the generated image to either tool, use a detailed SVG instead.
   - "note" is optional: use it only for a crisp one-line takeaway, not to repeat the body.
   - Don't put a "note" on every explain card. Use one only for a surprising insight or a misconception fix.
   - Keep the course language consistent everywhere, including SVG labels and slider labels. Avoid repeated facts, definitions-only rounds and "all of the above" shortcut questions.
5. Before you call publish_course, audit every lesson against this list: richly formatted explanation bodies, at least 3 card types and one hands-on type, at least half graded questions, one transfer question, plausible distractors, detailed and unique visuals (diagrams or saved images; animate processes where useful), notes only where useful, and simulation formulas that make sense. Fix problems with add_lesson first.
6. Call publish_course, then give the user the link. Mention they can share it and that reviews are scheduled automatically.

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
        "Add or replace one lesson's cards. Use a lessonId from the outline (or a new id plus a title to append a lesson). Cards: explain, mcq, true_false, multi, fill, order, match, hotspot (tap the right spot on an svg), simulate (sliders + live formulas + graph). Build practice, not a summary: 6–10 cards, at least half graded questions, at least 3 card types and one hands-on type (match, order, hotspot, simulate, multi, fill) where it fits. Include one transfer question and one misconception-buster; wrong options must be plausible mistakes; explanations must say why. Explain bodies must be richly formatted (## headings, **bold**, ==highlights==, callouts, lists, tables) — never flat paragraphs. Each explain card gets its own detailed \"svg\" of that card's idea, or a saved image when a realistic picture does the job better; animate processes with SMIL/CSS, never JavaScript or external assets, and never reuse an svg. Use add_image / add_image_from_url first and put the returned id in the card's \"image\" field. A lesson with explanations but no visual at all is rejected. Use a \"note\" only for a real takeaway. Check simulation formulas/units and make the goal non-trivial at the defaults. Returns which lessons are still empty.",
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
        return ok(`Saved lesson "${input.lessonId}" (${input.cards.length} cards). ${r.lessonsWithCards}/${r.lessonsTotal} lessons done. ${next}`, r);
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
