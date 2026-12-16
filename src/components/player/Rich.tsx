import { createContext, Fragment, useContext, type ReactNode } from "react";

/**
 * Safe, compact markdown for course content. Builds React elements directly,
 * so no HTML from a course is ever injected.
 *
 * Supported blocks: paragraphs, headings (#–####), unordered and ordered lists,
 * blockquotes/callouts ("> text" or "> [!TIP] ..."), pipe tables, fenced code,
 * and horizontal rules. Inline: **bold**, *italic*, `code`, ==highlight==,
 * ~~strike~~ and http(s) links.
 */
export type MarkdownBlock =
  | { kind: "heading"; level: 2 | 3 | 4; text: string }
  | { kind: "paragraph"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; start: number; items: string[] }
  | { kind: "quote"; lines: string[]; tone: "note" | "tip" | "info" | "warn" }
  | { kind: "table"; header: string[]; align: ("left" | "center" | "right" | undefined)[]; rows: string[][] }
  | { kind: "code"; text: string }
  | { kind: "hr" };

const BULLET = /^\s*[-*•]\s+/;
const ORDERED = /^\s*(\d+)[.)]\s+/;
const QUOTE = /^\s*>\s?(.*)$/;
const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

function isTableSeparator(line: string): boolean {
  const cells = splitRow(line);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c.trim()));
}

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((c) => c.trim());
}

function alignOf(cell: string): "left" | "center" | "right" | undefined {
  const s = cell.trim();
  const left = s.startsWith(":");
  const right = s.endsWith(":");
  if (left && right) return "center";
  if (right) return "right";
  if (left) return "left";
  return undefined;
}

function startsBlock(lines: string[], i: number): boolean {
  const line = lines[i];
  if (/^\s*```/.test(line)) return true;
  if (/^\s*#{1,6}\s+/.test(line)) return true;
  if (QUOTE.test(line)) return true;
  if (BULLET.test(line) || ORDERED.test(line)) return true;
  if (HR.test(line)) return true;
  if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) return true;
  return false;
}

export function parseMarkdown(text: string): MarkdownBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").trim().split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (line.trim() === "") {
      i++;
      continue;
    }

    const fence = /^\s*```/.exec(line);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
      i++; // closing fence (or past the end)
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }

    const heading = /^\s*(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const level = heading[1].length <= 2 ? 2 : heading[1].length === 3 ? 3 : 4;
      blocks.push({ kind: "heading", level, text: heading[2] });
      i++;
      continue;
    }

    if (QUOTE.test(line)) {
      const qlines: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) qlines.push(lines[i++].replace(QUOTE, "$1"));
      let tone: "note" | "tip" | "info" | "warn" = "note";
      const marker = /^\s*\[!(NOTE|TIP|WARNING|CAUTION|IMPORTANT)\]\s*(.*)$/i.exec(qlines[0] ?? "");
      if (marker) {
        const label = marker[1].toUpperCase();
        tone = label === "TIP" ? "tip" : label === "WARNING" || label === "CAUTION" ? "warn" : label === "IMPORTANT" ? "info" : "note";
        qlines[0] = marker[2];
        if (!qlines[0].trim() && qlines.length > 1) qlines.shift();
      }
      blocks.push({ kind: "quote", lines: qlines, tone });
      continue;
    }

    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map(alignOf);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        const row = splitRow(lines[i++]);
        rows.push(header.map((_, c) => row[c] ?? ""));
      }
      blocks.push({ kind: "table", header, align, rows });
      continue;
    }

    if (BULLET.test(line)) {
      const items: string[] = [];
      while (i < lines.length && BULLET.test(lines[i])) items.push(lines[i++].replace(BULLET, ""));
      blocks.push({ kind: "ul", items });
      continue;
    }

    if (ORDERED.test(line)) {
      const first = ORDERED.exec(line);
      const start = Number(first?.[1] ?? 1);
      const items: string[] = [];
      while (i < lines.length && ORDERED.test(lines[i])) items.push(lines[i++].replace(ORDERED, ""));
      blocks.push({ kind: "ol", start, items });
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ kind: "hr" });
      i++;
      continue;
    }

    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() !== "") {
      if (paragraph.length > 0 && startsBlock(lines, i)) break;
      paragraph.push(lines[i++]);
    }
    blocks.push({ kind: "paragraph", lines: paragraph });
  }

  return blocks;
}

function renderLines(lines: string[], keyPrefix: string): ReactNode[] {
  return lines.map((line, j) => (
    <Fragment key={`${keyPrefix}-${j}`}>
      {j > 0 && <br />}
      {inline(line)}
    </Fragment>
  ));
}

function renderBlock(block: MarkdownBlock, key: number): ReactNode {
  switch (block.kind) {
    case "heading": {
      const Tag: "h2" | "h3" | "h4" = block.level === 2 ? "h2" : block.level === 3 ? "h3" : "h4";
      return <Tag key={key}>{inline(block.text)}</Tag>;
    }
    case "paragraph":
      return <p key={key}>{renderLines(block.lines, `p-${key}`)}</p>;
    case "ul":
      return (
        <ul key={key}>
          {block.items.map((item, j) => (
            <li key={j}>{inline(item)}</li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol key={key} start={block.start !== 1 ? block.start : undefined}>
          {block.items.map((item, j) => (
            <li key={j}>{inline(item)}</li>
          ))}
        </ol>
      );
    case "quote":
      return (
        <blockquote key={key} className={`callout callout-${block.tone}`}>
          <p>{renderLines(block.lines, `q-${key}`)}</p>
        </blockquote>
      );
    case "table":
      return (
        <div className="table-wrap" key={key}>
          <table>
            <thead>
              <tr>
                {block.header.map((cell, c) => (
                  <th key={c} scope="col" style={block.align[c] ? { textAlign: block.align[c] } : undefined}>
                    {inline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c} style={block.align[c] ? { textAlign: block.align[c] } : undefined}>
                      {inline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "code":
      return (
        <pre key={key}>
          <code>{block.text}</code>
        </pre>
      );
    case "hr":
      return <hr key={key} />;
  }
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="prose">
      {parseMarkdown(text).map((block, i) => renderBlock(block, i))}
    </div>
  );
}

export function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re =
    /\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|\*(.+?)\*|`(.+?)`|==(.+?)==|~~(.+?)~~|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1] !== undefined) {
      out.push(
        <strong key={m.index}>
          <em>{m[1]}</em>
        </strong>,
      );
    } else if (m[2] !== undefined) out.push(<strong key={m.index}>{m[2]}</strong>);
    else if (m[3] !== undefined) out.push(<em key={m.index}>{m[3]}</em>);
    else if (m[4] !== undefined) out.push(<code key={m.index}>{m[4]}</code>);
    else if (m[5] !== undefined) out.push(<mark key={m.index}>{m[5]}</mark>);
    else if (m[6] !== undefined) out.push(<del key={m.index}>{m[6]}</del>);
    else if (m[7] !== undefined && m[8] !== undefined) {
      out.push(
        <a key={m.index} href={m[8]} target="_blank" rel="noreferrer noopener">
          {m[7]}
        </a>,
      );
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Course SVG as a data: URL for <img>. CSS and SMIL animations run; scripts never do. */
export function svgDataUrl(svg: string): string {
  const markup = /\sxmlns=/.test(svg) ? svg : svg.replace(/^<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
}

export function SvgFigure({ svg, label }: { svg: string; label?: string }) {
  const src = svgDataUrl(svg);
  return (
    <figure className="figure">
      {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from course content */}
      <img src={src} alt={label ?? ""} />
    </figure>
  );
}

export type CourseImage = { id: string; url: string; width: number; height: number; alt?: string };

/** The course's pictures from the user's material, looked up by cards' "image" id. */
export const CourseImages = createContext<ReadonlyMap<string, CourseImage>>(new Map());

export function CardImage({ id }: { id?: string }) {
  const images = useContext(CourseImages);
  const image = id ? images.get(id) : undefined;
  if (!image) return null;
  return (
    <figure className="figure photo">
      {/* eslint-disable-next-line @next/next/no-img-element -- stored in our bucket, already resized */}
      <img src={image.url} alt={image.alt ?? ""} width={image.width} height={image.height} loading="lazy" decoding="async" />
    </figure>
  );
}
