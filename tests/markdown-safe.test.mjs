import test from "node:test";
import assert from "node:assert/strict";
import { renderSafeMarkdown } from "../src/lib/markdown.ts";

test("safe markdown renders links, emphasis, lists and escapes html", () => {
  const html = renderSafeMarkdown(
    "Hello **world** and *club*.\n\n- One\n- Two\n\n1. First\n2. Second\n\nVisit https://example.com and [Join](https://greenacreeaglesfc.com).\n\n<script>alert(1)</script>"
  );
  assert.match(html, /<strong>world<\/strong>/);
  assert.match(html, /<em>club<\/em>/);
  assert.match(html, /<ul>/);
  assert.match(html, /<ol>/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test("safe markdown rejects javascript urls", () => {
  const html = renderSafeMarkdown("[Click](javascript:alert(1))");
  assert.doesNotMatch(html, /javascript:/i);
  assert.doesNotMatch(html, /<a /);
});

test("plain text can mix lines, bullets and URLs without blank separators", () => {
  const html = renderSafeMarkdown("Club\r\n**Schedule**\n- First\n\u2022 Second\nVisit https://example.com\n\nEnd");
  assert.match(html, /<p>Club<br \/><strong>Schedule<\/strong><\/p><ul><li>First<\/li><li>Second<\/li><\/ul>/);
  assert.match(html, /<p>Visit <a href="https:\/\/example.com\/?"/);
  assert.ok(html.endsWith("<p>End</p>"));
});

test("news links directly after a dash or colon remain clickable", () => {
  const html = renderSafeMarkdown("Form -https://example.com/apply?a=1&b=2\nDetails:https://example.com/news.");
  assert.ok(html.includes('href="https://example.com/apply?a=1&amp;b=2"'));
  assert.ok(html.includes('href="https://example.com/news"'));
});
