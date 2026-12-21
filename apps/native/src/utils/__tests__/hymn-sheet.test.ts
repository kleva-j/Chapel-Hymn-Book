/**
 * Unit + property tests for the pure print/PDF sheet helpers.
 *
 * The HTML must be safe to render in a print WebView (all data escaped),
 * self-contained (no external assets), and include the same content the
 * detail screen shows. Filenames must never allow path traversal.
 */

import fc from "fast-check";

import type { Hymn } from "../../data/models";
import {
  buildHymnPdfFileName,
  buildHymnSheetHtml,
  escapeHtml,
} from "../hymn-sheet";

function makeHymn(overrides: Partial<Hymn> = {}): Hymn {
  return {
    id: 47,
    title: "Amazing Grace",
    number: 47,
    language: "English",
    content: "",
    verses: ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
    chorus: undefined,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

describe("escapeHtml", () => {
  it("escapes HTML-sensitive characters in the right order", () => {
    expect(escapeHtml(`<script>alert("x&y")</script>'`)).toBe(
      "&lt;script&gt;alert(&quot;x&amp;y&quot;)&lt;/script&gt;&#39;",
    );
    expect(escapeHtml("&lt;already&gt;")).toBe("&amp;lt;already&amp;gt;");
  });

  it("never leaves raw tag delimiters in escaped text (property)", () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const escaped = escapeHtml(raw);
        expect(escaped).not.toMatch(/[<>"']/);
      }),
    );
  });
});

describe("buildHymnSheetHtml", () => {
  it("includes the hymn number, title, numbered verses, and footer", () => {
    const html = buildHymnSheetHtml(makeHymn());
    expect(html).toContain("<title>Hymn 47: Amazing Grace</title>");
    expect(html).toContain("Hymn 47");
    expect(html).toContain("Amazing Grace");
    expect(html).toContain("1.</span><p>Amazing grace, how sweet the sound</p>");
    expect(html).toContain("2.</span><p>That saved a wretch like me</p>");
    expect(html).toContain("— Chapel Hymnbook");
  });

  it("omits the language label for English but shows other languages", () => {
    expect(buildHymnSheetHtml(makeHymn())).not.toContain("· English");
    const yoruba = buildHymnSheetHtml(makeHymn({ language: "Yoruba" }));
    expect(yoruba).toContain("Hymn 47 · Yoruba");
  });

  it("renders a chorus block only when a chorus is present", () => {
    expect(buildHymnSheetHtml(makeHymn())).not.toContain('class="chorus"');
    const withChorus = buildHymnSheetHtml(
      makeHymn({ chorus: "Refrain line one\nRefrain line two" }),
    );
    expect(withChorus).toContain('class="chorus"');
    expect(withChorus).toContain("Refrain line one\nRefrain line two");
  });

  it("escapes data in the title, language, chorus, and verses", () => {
    const payload = `<img src=x onerror="alert('x')">&`;
    const html = buildHymnSheetHtml(
      makeHymn({
        title: payload,
        language: payload,
        chorus: payload,
        verses: [payload],
      }),
    );
    expect(html).not.toContain(payload);
    expect(html).not.toContain("<img src=x");
    expect(html).toContain(escapeHtml(payload));
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;");
  });

  it("handles malformed/empty content without throwing", () => {
    const html = buildHymnSheetHtml(
      makeHymn({
        title: "",
        language: null,
        chorus: "   ",
        verses: [],
      }),
    );
    expect(html).toContain("<title>Hymn 47: </title>");
    expect(html).not.toContain('class="chorus"');
    expect(html).not.toContain('class="verses"');
  });

  it("round-trips arbitrary text only in escaped form (property)", () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.array(fc.string(), { maxLength: 6 }),
        (title, verses) => {
          const hymn = makeHymn({ title, verses });
          const html = buildHymnSheetHtml(hymn);
          expect(html).toContain(escapeHtml(title));
          for (const verse of verses) {
            expect(html).toContain(escapeHtml(verse));
          }
        },
      ),
    );
  });
});

describe("buildHymnPdfFileName", () => {
  it("builds a readable filename from number and title", () => {
    expect(buildHymnPdfFileName({ number: 47, title: "Amazing Grace" })).toBe(
      "Hymn-47-Amazing-Grace.pdf",
    );
  });

  it("folds diacritics and strips punctuation/path characters", () => {
    expect(
      buildHymnPdfFileName({
        number: 12,
        title: "Ọpẹ́ // Live (Amen)?",
      }),
    ).toBe("Hymn-12-Ope-Live-Amen.pdf");
    expect(
      buildHymnPdfFileName({ number: 3, title: "../../etc/passwd" }),
    ).toBe("Hymn-3-etc-passwd.pdf");
  });

  it("falls back to the number when the title has no usable characters", () => {
    expect(buildHymnPdfFileName({ number: 8, title: "✨ !!!" })).toBe(
      "Hymn-8.pdf",
    );
  });

  it.each([
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
  ])("falls back for invalid hymn number %p", (number) => {
    expect(buildHymnPdfFileName({ number, title: "Amazing Grace" })).toBe(
      "Hymn-hymn-Amazing-Grace.pdf",
    );
  });

  it("never emits path separators or traversal segments (property)", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9999 }), fc.string(), (number, title) => {
        const name = buildHymnPdfFileName({ number, title });
        expect(name).toMatch(/^Hymn-\d+(-[A-Za-z0-9]+)*\.pdf$/);
        expect(name).not.toContain("/");
        expect(name).not.toContain("\\");
        expect(name).not.toContain("..");
      }),
    );
  });
});
