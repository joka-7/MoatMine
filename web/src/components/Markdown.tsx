import { Fragment, type ReactNode } from "react";
import { webUrl } from "@/lib/safeUrl";

/**
 * The small part of Markdown AI models answer in: headings, lists, tables, bold, italics, code and
 * links. It builds React elements and never HTML, so nothing in an answer can run as script; links
 * open only if they are http(s).
 */

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*|\[[^\]\n]+\]\([^)\s]+\))/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>;
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      const href = webUrl(link[2]);
      return href ? <a key={i} href={href} target="_blank" rel="noreferrer">{link[1]}</a> : <Fragment key={i}>{link[1]}</Fragment>;
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

const BULLET = /^\s*[-*•]\s+/;
const NUMBER = /^\s*\d+[.)]\s+/;
const HEADING = /^#{1,6}\s+/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|[\s:|-]+\|\s*$/;

type Kind = "bullets" | "numbers" | "table" | "heading" | "code" | "text";
interface Block {
  readonly kind: Kind;
  readonly lines: string[];
}

function kindOf(line: string): Kind {
  if (TABLE_ROW.test(line)) return "table";
  if (HEADING.test(line)) return "heading";
  if (BULLET.test(line)) return "bullets";
  if (NUMBER.test(line)) return "numbers";
  return "text";
}

function blocksOf(source: string): Block[] {
  const blocks: Block[] = [];
  let open = null as Block | null;
  for (const line of source.split("\n")) {
    if (line.trim().startsWith("```")) {
      open = open?.kind === "code" ? null : { kind: "code", lines: [] };
      if (open) blocks.push(open);
    } else if (open?.kind === "code") {
      open.lines.push(line);
    } else if (!line.trim()) {
      open = null;
    } else {
      const kind = kindOf(line);
      if (!open || open.kind !== kind || kind === "heading") {
        open = { kind, lines: [] };
        blocks.push(open);
      }
      open.lines.push(line);
    }
  }
  return blocks;
}

const cells = (row: string): string[] => row.trim().slice(1, -1).split("|").map((c) => c.trim());

function Table({ lines }: { lines: readonly string[] }) {
  const [head, ...body] = lines.filter((l) => !TABLE_RULE.test(l)).map(cells);
  return (
    <div className="scroll-x">
      <table>
        <thead><tr>{head?.map((c, i) => <th key={i}>{inline(c)}</th>)}</tr></thead>
        <tbody>{body.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function BlockView({ block: { kind, lines } }: { block: Block }) {
  switch (kind) {
    case "table": return <Table lines={lines} />;
    case "code": return <pre dir="ltr">{lines.join("\n")}</pre>;
    case "heading": return <p className="md-h">{inline((lines[0] ?? "").replace(HEADING, ""))}</p>;
    case "bullets": return <ul>{lines.map((l, i) => <li key={i}>{inline(l.replace(BULLET, ""))}</li>)}</ul>;
    case "numbers": return <ol start={parseInt(lines[0] ?? "1", 10)}>{lines.map((l, i) => <li key={i}>{inline(l.replace(NUMBER, ""))}</li>)}</ol>;
    case "text": return <p>{lines.map((l, i) => <Fragment key={i}>{i > 0 && <br />}{inline(l)}</Fragment>)}</p>;
  }
}

export default function Markdown({ text }: { text: string }) {
  // blocks have no identity of their own and never reorder: the text is replaced as a whole
  return <div className="md" dir="auto">{blocksOf(text).map((b, i) => <BlockView key={i} block={b} />)}</div>;
}
