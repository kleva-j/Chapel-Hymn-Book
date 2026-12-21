/**
 * Pure hymn → printable sheet helpers.
 *
 * `hymn-sheet.ts` has no `react-native` or `expo-*` imports so it can be
 * unit/property tested in the plain-node jest runtime. The native print/share
 * wiring lives in `hymn-export.ts`.
 */

import type { Hymn } from "../data/models";

/**
 * Escape text for interpolation into HTML body text, attributes, and tags.
 * Ampersands are replaced first so already-written entities are not doubly
 * decoded when the rest of the replacements run.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Build a filesystem-safe PDF filename such as `Hymn-47-Amazing-Grace.pdf`.
 *
 * Diacritics are folded and every non-alphanumeric run becomes a single `-`,
 * so titles can never introduce a path separator or traversal segment. Titles
 * that normalize to an empty slug still produce a usable `Hymn-<n>.pdf`.
 */
export function buildHymnPdfFileName(
  hymn: Pick<Hymn, "number" | "title">,
): string {
  const slug = hymn.title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  const number =
    Number.isSafeInteger(hymn.number) && hymn.number > 0
      ? hymn.number
      : "hymn";
  return `Hymn-${number}${slug ? `-${slug}` : ""}.pdf`;
}

/**
 * Render a self-contained, print-friendly HTML hymn sheet.
 *
 * The HTML avoids local/remote asset URLs (expiring or blocked in iOS print
 * WebViews) and uses system font stacks so it renders identically offline on
 * iOS and Android. Every data field is escaped; line breaks inside lyrics are
 * preserved via `white-space: pre-wrap` rather than injected `<br>` tags.
 */
export function buildHymnSheetHtml(hymn: Hymn): string {
  const number = escapeHtml(String(hymn.number));
  const title = escapeHtml(hymn.title);
  const showLanguage =
    typeof hymn.language === "string" &&
    hymn.language.trim().length > 0 &&
    hymn.language !== "English";
  const language = showLanguage ? escapeHtml(hymn.language as string) : null;
  const titleTag = `Hymn ${number}: ${title}`;
  const chorus = hymn.chorus?.trim()
    ? `
      <section class="chorus" aria-label="Chorus">
        <h2>Chorus</h2>
        <p>${escapeHtml(hymn.chorus)}</p>
      </section>`
    : "";
  const verses =
    hymn.verses.length > 0
      ? `
      <ol class="verses">
${hymn.verses
  .map(
    (verse, i) =>
      `        <li><span class="verse-number">${i + 1}.</span><p>${escapeHtml(verse)}</p></li>`,
  )
  .join("\n")}
      </ol>`
      : "";

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${titleTag}</title>
    <style>
      @page { margin: 18mm; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 0;
        color: #1a1a1a;
        background: #ffffff;
        font-family: Georgia, "Times New Roman", serif;
        font-size: 11.5pt;
        line-height: 1.55;
      }
      header {
        border-bottom: 1px solid #d8d2c4;
        padding-bottom: 10pt;
        margin-bottom: 14pt;
      }
      .eyebrow {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 9pt;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        color: #6b6457;
        margin: 0 0 4pt;
      }
      h1 {
        font-size: 21pt;
        line-height: 1.2;
        margin: 0;
        font-weight: 700;
      }
      .chorus {
        background: #f6f1e7;
        border-left: 3pt solid #8a6d3b;
        padding: 9pt 12pt;
        margin: 0 0 14pt;
        break-inside: avoid;
      }
      .chorus h2 {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 8.5pt;
        letter-spacing: 0.1em;
        text-transform: uppercase;
        color: #6b6457;
        margin: 0 0 4pt;
      }
      .chorus p, .verses p {
        margin: 0;
        white-space: pre-wrap;
      }
      .verses {
        list-style: none;
        margin: 0;
        padding: 0;
      }
      .verses li {
        display: flex;
        gap: 10pt;
        margin: 0 0 11pt;
        break-inside: avoid;
      }
      .verse-number {
        flex: 0 0 18pt;
        font-weight: 600;
        color: #6b6457;
        font-variant-numeric: tabular-nums;
      }
      .verses p { flex: 1; }
      footer {
        margin-top: 18pt;
        padding-top: 8pt;
        border-top: 1px solid #d8d2c4;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-size: 8.5pt;
        color: #6b6457;
      }
    </style>
  </head>
  <body>
    <header>
      <p class="eyebrow">Hymn ${number}${language ? ` · ${language}` : ""}</p>
      <h1>${title}</h1>
    </header>${chorus}${verses}
    <footer>— Chapel Hymnbook</footer>
  </body>
</html>`;
}
