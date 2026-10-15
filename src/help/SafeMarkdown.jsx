import { Fragment } from "react";
export const safeHelpLink = (href) =>
  /^(https?:\/\/|mailto:)/i.test(href) || /^\/(?!\/)/.test(href)
    ? href
    : undefined;
// Only React text nodes and an explicit element allowlist; raw HTML stays text.
export default function SafeMarkdown({ text, renderText = (value) => value }) {
  const inline = (line) =>
    line
      .split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^\s)]+\))/g)
      .map((part, i) => {
        if (part.startsWith("**") && part.endsWith("**"))
          return <strong key={i}>{renderText(part.slice(2, -2))}</strong>;
        if (part.startsWith("`") && part.endsWith("`"))
          return <code key={i}>{renderText(part.slice(1, -1))}</code>;
        const link = /^\[([^\]]+)\]\(([^\s)]+)\)$/.exec(part);
        if (link && safeHelpLink(link[2]))
          return (
            <a key={i} href={link[2]} target="_blank" rel="noopener noreferrer">
              {renderText(link[1])}
            </a>
          );
        return <Fragment key={i}>{renderText(part)}</Fragment>;
      });
  return (
    <div style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
      {String(text || "")
        .split("\n")
        .map((line, i) => (
          <div key={i}>{inline(line) || <br />}</div>
        ))}
    </div>
  );
}
