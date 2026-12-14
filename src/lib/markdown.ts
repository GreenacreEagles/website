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

const isSafeHttpUrl = (value: string) => {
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

  let text = raw.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_match, label: string, href: string) => {
    const safeLabel = escapeHtml(label);
    if (!isSafeHttpUrl(href)) return safeLabel;
    return park(externalLink(href, safeLabel));
  });

  text = escapeHtml(text).replace(/\u0000LINK(\d+)\u0000/g, (_match, index: string) => `\u0000LINK${index}\u0000`);

  // Restore parked tokens that were escaped (null bytes survive escapeHtml).
  // Autolink bare https URLs that remain in the escaped text.
  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, (_match, lead: string, href: string) => {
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

  const blocks = input.split(/\n{2,}/);
  const html: string[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((line) => line.trimEnd());
    const bulletItems = lines.every((line) => /^[-*]\s+/.test(line.trim()));
    const numberedItems = lines.every((line) => /^\d+\.\s+/.test(line.trim()));

    if (bulletItems) {
      html.push(renderList(lines.map((line) => line.trim().replace(/^[-*]\s+/, "")), false));
      continue;
    }
    if (numberedItems) {
      html.push(renderList(lines.map((line) => line.trim().replace(/^\d+\.\s+/, "")), true));
      continue;
    }

    html.push(`<p>${inlineMarkdown(lines.join("\n"))}</p>`);
  }

  return html.join("");
};
