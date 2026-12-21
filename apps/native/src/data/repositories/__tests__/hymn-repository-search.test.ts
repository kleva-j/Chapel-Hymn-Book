/**
 * Behaviour tests for `hymnRepository.searchHymns` with a mocked Drizzle
 * handle. Covers the routing/fallback rules that decide whether a query hits
 * FTS5, the numeric index, or the LIKE fallback — including the error path
 * where an FTS parse failure must not escape to the caller.
 */

import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";

import type { HymnRow } from "../../database/schema";
import { db } from "../../database/service";
import { hymnRepository } from "../hymn-repository-sqlite";

jest.mock("../../database/service", () => ({
  db: { all: jest.fn(), select: jest.fn() },
  initializeDatabase: jest.fn(),
}));

const mockedDb = db as unknown as {
  all: jest.Mock;
  select: jest.Mock;
};

const sqliteDialect = new SQLiteSyncDialect();

function makeRow(overrides: Partial<HymnRow> = {}): HymnRow {
  return {
    id: 1,
    title: "Amazing Grace",
    number: 47,
    language: "English",
    content: "Amazing grace how sweet the sound",
    verses: JSON.stringify(["Amazing grace"]),
    chorus: null,
    createdAt: "2026-01-02 03:04:05",
    updatedAt: "2026-01-02 03:04:05",
    ...overrides,
  };
}

function makeSelectChain(rows: HymnRow[]) {
  const chain = {
    from: jest.fn(),
    where: jest.fn(),
    orderBy: jest.fn(),
    limit: jest.fn(),
    all: jest.fn(async () => rows),
  };
  chain.from.mockReturnValue(chain);
  chain.where.mockReturnValue(chain);
  chain.orderBy.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  return chain;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedDb.all.mockResolvedValue([]);
  mockedDb.select.mockReturnValue(makeSelectChain([]));
});

describe("hymnRepository.searchHymns", () => {
  it("short-circuits empty and whitespace-only queries without touching SQLite", async () => {
    await expect(hymnRepository.searchHymns("")).resolves.toEqual([]);
    await expect(hymnRepository.searchHymns("   \n\t")).resolves.toEqual([]);
    expect(mockedDb.all).not.toHaveBeenCalled();
    expect(mockedDb.select).not.toHaveBeenCalled();
  });

  it("routes digits-only queries to an exact hymn-number lookup", async () => {
    const chain = makeSelectChain([makeRow({ number: 47 })]);
    mockedDb.select.mockReturnValue(chain);

    const results = await hymnRepository.searchHymns("47");

    expect(chain.where).toHaveBeenCalledTimes(1);
    const predicate = chain.where.mock.calls[0]?.[0];
    expect(sqliteDialect.sqlToQuery(predicate)).toMatchObject({
      sql: '"hymns"."number" = ?',
      params: [47],
    });
    expect(mockedDb.all).not.toHaveBeenCalled();
    expect(results.map((h) => h.number)).toEqual([47]);
  });

  it("returns mapped rows from the FTS5 query when it matches", async () => {
    mockedDb.all.mockResolvedValue([makeRow({ number: 12 })]);

    const results = await hymnRepository.searchHymns("amazing");

    expect(mockedDb.all).toHaveBeenCalledTimes(1);
    expect(mockedDb.select).not.toHaveBeenCalled();
    expect(results).toHaveLength(1);
    expect(results[0]?.number).toBe(12);
    expect(results[0]?.createdAt.toISOString()).toBe("2026-01-02T03:04:05.000Z");
  });

  it("falls back to LIKE when the FTS5 query throws", async () => {
    mockedDb.all.mockRejectedValueOnce(new Error("fts5: syntax error"));
    const chain = makeSelectChain([makeRow({ number: 21 })]);
    mockedDb.select.mockReturnValue(chain);

    const results = await hymnRepository.searchHymns("amazing grace");

    expect(chain.where).toHaveBeenCalledTimes(1);
    expect(results.map((h) => h.number)).toEqual([21]);
  });

  it("returns no results for an ASCII query with zero FTS matches", async () => {
    mockedDb.all.mockResolvedValue([]);

    await expect(hymnRepository.searchHymns("zzzz")).resolves.toEqual([]);
    expect(mockedDb.select).not.toHaveBeenCalled();
  });

  it("falls back to LIKE for non-ASCII queries with zero FTS matches", async () => {
    mockedDb.all.mockResolvedValue([]);
    const chain = makeSelectChain([makeRow({ number: 5, language: "Yoruba" })]);
    mockedDb.select.mockReturnValue(chain);

    const results = await hymnRepository.searchHymns("café");

    expect(chain.where).toHaveBeenCalledTimes(1);
    expect(results.map((h) => h.number)).toEqual([5]);
  });

  it("skips FTS when the sanitizer leaves no tokens and searches with LIKE", async () => {
    const chain = makeSelectChain([makeRow({ number: 8 })]);
    mockedDb.select.mockReturnValue(chain);

    const results = await hymnRepository.searchHymns("+++");

    expect(mockedDb.all).not.toHaveBeenCalled();
    expect(results.map((h) => h.number)).toEqual([8]);
  });
});
