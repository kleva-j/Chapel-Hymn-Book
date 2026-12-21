/**
 * Unit + property tests for the repository's SQLite row mapping.
 *
 * `mapRow` is the boundary between persisted JSON/timestamp strings and the
 * app's `Hymn` model. Malformed rows must degrade safely (empty verses,
 * undefined chorus) rather than crash the detail/list screens, and SQLite's
 * space-separated UTC timestamps must normalize to ISO-8601 before building
 * a `Date`.
 */

import fc from "fast-check";

import type { HymnRow } from "../../database/schema";
import { DatabaseConnectionError, HymnNotFoundError } from "../../models";
import { mapRow, toDatabaseError } from "../hymn-repository-sqlite";

// Avoid opening the real expo-sqlite handle at import time — these tests only
// exercise the pure mapping / error helpers.
jest.mock("../../database/service", () => ({
  db: {},
  initializeDatabase: jest.fn(),
}));

function makeRow(overrides: Partial<HymnRow> = {}): HymnRow {
  return {
    id: 1,
    title: "Amazing Grace",
    number: 47,
    language: "English",
    content: "Amazing grace",
    verses: JSON.stringify(["Verse one", "Verse two"]),
    chorus: "Refrain",
    createdAt: "2026-01-02 03:04:05",
    updatedAt: "2026-01-02 03:04:05",
    ...overrides,
  };
}

describe("mapRow", () => {
  it("maps columns to the Hymn model", () => {
    const hymn = mapRow(
      makeRow({ language: "Yoruba", chorus: "Chorus line" }),
    );

    expect(hymn).toEqual({
      id: 1,
      title: "Amazing Grace",
      number: 47,
      language: "Yoruba",
      content: "Amazing grace",
      verses: ["Verse one", "Verse two"],
      chorus: "Chorus line",
      createdAt: new Date("2026-01-02T03:04:05.000Z"),
      updatedAt: new Date("2026-01-02T03:04:05.000Z"),
    });
  });

  it("normalizes SQLite timestamps to UTC ISO strings", () => {
    const hymn = mapRow(
      makeRow({
        createdAt: "2025-12-31 23:59:59",
        updatedAt: "2026-01-02 03:04:05",
      }),
    );

    expect(hymn.createdAt.toISOString()).toBe("2025-12-31T23:59:59.000Z");
    expect(hymn.updatedAt.toISOString()).toBe("2026-01-02T03:04:05.000Z");
  });

  it("leaves already-ISO timestamps untouched", () => {
    const hymn = mapRow(
      makeRow({ createdAt: "2026-01-02T03:04:05+01:00" }),
    );
    expect(Number.isNaN(hymn.createdAt.getTime())).toBe(false);
    expect(hymn.createdAt.toISOString()).toBe("2026-01-02T02:04:05.000Z");
  });

  it("maps null chorus to undefined", () => {
    expect(mapRow(makeRow({ chorus: null })).chorus).toBeUndefined();
  });

  it.each([
    ["malformed JSON", "{not json"],
    ["non-array JSON", JSON.stringify({ first: "Verse one" })],
    ["empty string", ""],
  ])("degrades safely for %s verses", (_, verses) => {
    expect(mapRow(makeRow({ verses })).verses).toEqual([]);
  });

  it("drops non-string entries from the verses array", () => {
    const verses = JSON.stringify(["Keep me", 3, null, { text: "no" }, "Me too"]);
    expect(mapRow(makeRow({ verses })).verses).toEqual(["Keep me", "Me too"]);
  });

  it("round-trips arbitrary verse arrays and nullable chorus values", () => {
    fc.assert(
      fc.property(
        fc.array(fc.string()),
        fc.option(fc.string(), { nil: null }),
        (verses, chorus) => {
          const hymn = mapRow(
            makeRow({ verses: JSON.stringify(verses), chorus }),
          );
          expect(hymn.verses).toEqual(verses);
          expect(hymn.chorus).toBe(chorus ?? undefined);
        },
      ),
    );
  });
});

describe("toDatabaseError", () => {
  it("preserves HymnNotFoundError instances", () => {
    const notFound = new HymnNotFoundError(47);
    expect(toDatabaseError(notFound)).toBe(notFound);
  });

  it("wraps unknown errors as DatabaseConnectionError", () => {
    const wrapped = toDatabaseError(new Error("disk full"));
    expect(wrapped).toBeInstanceOf(DatabaseConnectionError);
    expect((wrapped as DatabaseConnectionError).message).toContain("disk full");
  });
});
