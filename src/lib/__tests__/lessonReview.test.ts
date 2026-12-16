import { describe, expect, it } from "vitest";
import { reviewLesson } from "../lessonReview";
import { Lesson } from "../schema";

describe("lesson design review", () => {
  it("flags flat text, generic box diagrams, repeated SVGs and note spam", () => {
    const box = '<svg viewBox="0 0 360 200"><rect x="10" y="10" width="80" height="40"/><text x="20" y="35">A</text><rect x="120" y="10" width="80" height="40"/><text x="130" y="35">B</text></svg>';
    const lesson = Lesson.parse({
      id: "l1",
      title: "Test",
      cards: [
        { type: "explain", body: "Just **bold** text", svg: box, note: "one" },
        { type: "explain", body: "## Heading\n\n> Callout", svg: box, note: "two" },
        { type: "mcq", question: "Q?", options: ["a", "b"], answer: 0 },
      ],
    });
    const issues = reviewLesson(lesson.cards).join("\n");
    expect(issues).toMatch(/card 1 \(explain\): body uses 0 rich formats/);
    expect(issues).toMatch(/SVG looks like a generic row of labeled boxes/);
    expect(issues).toMatch(/card 2 reuses the same SVG as card 1/);
    expect(issues).toMatch(/every explain card has a note/);
  });

  it("passes a rich lesson with a detailed visual and varied practice", () => {
    const cell =
      '<svg viewBox="0 0 360 240"><circle cx="180" cy="120" r="80"/><path d="M100 120h160"/><text x="180" y="20">Cell</text></svg>';
    const lesson = Lesson.parse({
      id: "l1",
      title: "Test",
      cards: [
        { type: "explain", body: "## The cell\n\n> **Key idea:** membranes keep the cell together.", svg: cell },
        { type: "mcq", question: "Q?", options: ["a", "b"], answer: 0, explanation: "Because a." },
        { type: "match", pairs: [{ left: "a", right: "b" }, { left: "c", right: "d" }, { left: "e", right: "f" }] },
      ],
    });
    expect(reviewLesson(lesson.cards)).toEqual([]);
  });
});
