import { isQuestion, type Card, type ExplainCard } from "./schema";

const HANDS_ON = ["match", "order", "hotspot", "simulate", "multi", "fill"] as const;

/** How many structural markdown formats a body uses. Bold alone does not count. */
function richFormatCount(body: string): number {
  const checks = [
    /^\s*#{1,6}\s+\S/m, // heading
    /^\s*>\s+/m, // callout
    /^\s*(?:[-*•]|\d+[.)])\s+\S/m, // list
    /==[^=\n]+==/, // highlight
    /```/, // code fence
    /^\s*\|.*\|\s*\n\s*\|?\s*:?-{3,}/m, // pipe table with separator row
  ];
  return checks.filter((re) => re.test(body)).length;
}

/**
 * A row of labeled rounded boxes is the usual "I need an SVG" placeholder.
 * It has rectangles and text but no drawn subject (no paths, circles, lines,
 * arrows, animation, etc.).
 */
function isBoxDiagram(svg: string): boolean {
  const drawnShapes =
    svg.match(/<(?:path|circle|ellipse|line|polyline|polygon|animate|animateTransform|animateMotion|use|image)\b/gi)?.length ?? 0;
  if (drawnShapes > 0) return false;
  const rects = svg.match(/<rect\b/gi)?.length ?? 0;
  const texts = svg.match(/<text\b/gi)?.length ?? 0;
  return rects >= 2 && texts >= 2;
}

/**
 * Non-blocking design check for one lesson. It never rejects a lesson; the
 * warnings are appended to the add_lesson tool reply so the building AI can
 * improve the cards before publishing.
 */
export function reviewLesson(cards: Card[]): string[] {
  const issues: string[] = [];

  cards.forEach((card, i) => {
    const n = i + 1;
    if (card.type === "explain") {
      const formats = richFormatCount(card.body);
      if (formats < 2) {
        issues.push(
          `card ${n} (explain): body uses ${formats} rich format${formats === 1 ? "" : "s"}; use at least two of ## heading, > callout, table, list, ==highlight== or code (bold alone doesn't count).`,
        );
      }
      if (!card.svg && !card.image) issues.push(`card ${n} (explain): no visual; add a detailed SVG or a saved image.`);
    }
    if ("svg" in card && card.svg && isBoxDiagram(card.svg)) {
      issues.push(`card ${n}: SVG looks like a generic row of labeled boxes; draw the actual subject and mechanism with shapes and arrows.`);
    }
  });

  const svgSeen = new Map<string, number>();
  cards.forEach((card, i) => {
    if (!("svg" in card) || !card.svg) return;
    const previous = svgSeen.get(card.svg);
    if (previous !== undefined) issues.push(`card ${i + 1} reuses the same SVG as card ${previous}.`);
    else svgSeen.set(card.svg, i + 1);
  });

  const explains = cards.filter((c): c is ExplainCard => c.type === "explain");
  if (explains.length >= 2 && explains.every((c) => c.note)) {
    issues.push("every explain card has a note; keep notes only for surprising takeaways.");
  }

  const types = new Set(cards.map((c) => c.type));
  if (types.size < 3) issues.push(`only ${types.size} card type${types.size === 1 ? "" : "s"}; use at least 3.`);
  if (!HANDS_ON.some((t) => types.has(t))) {
    issues.push("no hands-on card (match, order, hotspot, simulate, multi or fill).");
  }

  const questions = cards.filter(isQuestion).length;
  if (questions * 2 < cards.length) {
    issues.push(`only ${questions} of ${cards.length} cards are graded questions; at least half should be practice.`);
  }

  return issues.slice(0, 8);
}
