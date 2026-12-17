/**
 * Safe subset Markdown → HTML for public brochure content.
 * Supports: paragraphs, line breaks, bold, italic, lists, autolinks, [text](url).
 * Strips raw HTML and blocks javascript:/data: URLs.
 */

const ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
};

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ESCAPE_MAP[char] ?? char);

export const isSafeHttpUrl = (value: string) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

const externalLink = (href: string, labelHtml: string) =>
  `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`;

const inlineMarkdown = (raw: string) => {
  // Protect links first so emphasis cannot rewrite attributes like target="_blank".
  const slots: string[] = [];
  const park = (html: string) => {
    const token = `\u0000LINK${slots.length}\u0000`;
    slots.push(html);
    return token;
  };

  let text = raw.replaceAll("\u0000", "").replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, href: string) => {
    const safeLabel = escapeHtml(label);
    if (!isSafeHttpUrl(href)) return safeLabel;
    return park(externalLink(href, safeLabel));
  });

  text = escapeHtml(text).replace(/\u0000LINK(\d+)\u0000/g, (_match, index: string) => `\u0000LINK${index}\u0000`);

  // Restore parked tokens that were escaped (null bytes survive escapeHtml).
  // Autolink bare https URLs that remain in the escaped text.
  text = text.replace(/(^|[\s(:\u2013\u2014-])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (_match, lead: string, href: string) => {
    const decoded = href.replace(/&amp;/g, "&");
    if (!isSafeHttpUrl(decoded)) return `${lead}${href}`;
    return `${lead}${park(externalLink(decoded, href))}`;
  });

  // Bold then italic using asterisks only (underscores would collide with HTML attrs).
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>");

  text = text.replace(/\u0000LINK(\d+)\u0000/g, (_match, index: string) => slots[Number(index)] ?? "");
  return text.replace(/\n/g, "<br />");
};

const renderList = (items: string[], ordered: boolean) => {
  const tag = ordered ? "ol" : "ul";
  return `<${tag}>${items.map((item) => `<li>${inlineMarkdown(item)}</li>`).join("")}</${tag}>`;
};

export const renderSafeMarkdown = (source: string | null | undefined): string => {
  const input = String(source ?? "").replace(/\r\n/g, "\n").trim();
  if (!input) return "";

  const html: string[] = [];
  let lines: string[] = [];
  let kind = "paragraph";
  function flush() {
    if (!lines.length) return;
    html.push(kind === "paragraph" ? '<p>' + inlineMarkdown(lines.join("\n")) + '</p>' : renderList(lines, kind === "ordered"));
    lines = [];
  }
  for (const line of input.split("\n")) {
    if (!line.trim()) {
      flush();
      continue;
    }
    const marker = line.match(/^\s*([-*\u2022]|\d+\.)\s+/);
    const next = !marker ? "paragraph" : marker[1].endsWith(".") ? "ordered" : "bullet";
    if (next !== kind) flush();
    kind = next;
    lines.push(line.slice(marker?.[0].length ?? 0).trimEnd());
  }
  flush();
  return html.join("");
};
