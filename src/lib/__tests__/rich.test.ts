import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown, parseMarkdown, svgDataUrl } from "@/components/player/Rich";

describe("course markdown", () => {
  it("parses headings, lists, callouts, tables and code fences", () => {
    const blocks = parseMarkdown(
      "## Heading\n\n1. first\n2. second\n\n> [!TIP]\n> **Key** ==idea==\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n```\nconst x = 1;\n```",
    );
    expect(blocks.map((b) => b.kind)).toEqual(["heading", "ol", "quote", "table", "code"]);
    const quote = blocks[2];
    expect(quote.kind === "quote" && quote.tone).toBe("tip");
  });

  it("renders rich formatting safely", () => {
    const html = renderToStaticMarkup(
      createElement(Markdown, {
        text: "## Title\n\n**bold** ==mark== <script>alert(1)</script>\n\n> Note\n\n| A | B |\n|---|---|\n| x | y |",
      }),
    );
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<mark>mark</mark>");
    expect(html).toContain("<table>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("keeps animated SVG intact in the data URL", () => {
    const svg =
      '<svg viewBox="0 0 360 240"><style>@keyframes pulse{}</style><circle><animate attributeName="r" values="1;2" dur="2s" repeatCount="indefinite"/></circle></svg>';
    const decoded = decodeURIComponent(svgDataUrl(svg).split(",")[1]);
    expect(decoded).toContain("<animate");
    expect(decoded).toContain("@keyframes pulse");
  });
});
