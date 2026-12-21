/**
 * Tests for the native print / PDF export wiring with mocked Expo modules.
 * Verifies the HTML sheet is passed to expo-print, the renamed cache file is
 * handed to expo-sharing with PDF metadata, and failures degrade to tagged
 * results instead of throwing.
 */

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File } from "expo-file-system";

import type { Hymn } from "../../data/models";
import {
  createHymnPdfFile,
  printHymnSheet,
  shareHymnPdf,
} from "../hymn-export";

jest.mock("expo-print", () => ({
  printAsync: jest.fn(),
  printToFileAsync: jest.fn(),
}));

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

jest.mock("expo-file-system", () => {
  class MockFile {
    uri: string;
    exists = false;
    constructor(...parts: Array<string | { uri: string }>) {
      this.uri = parts
        .map((part) => (typeof part === "string" ? part : part.uri))
        .join("/");
    }
    delete() {
      mockDeletedUris.push(this.uri);
    }
    copy() {}
  }
  return {
    File: MockFile,
    Paths: { cache: "file:///cache" },
  };
});

const mockedPrintAsync = Print.printAsync as jest.Mock;
const mockedPrintToFileAsync = Print.printToFileAsync as jest.Mock;
const mockedIsAvailableAsync = Sharing.isAvailableAsync as jest.Mock;
const mockedShareAsync = Sharing.shareAsync as jest.Mock;
const mockDeletedUris: string[] = [];

function makeHymn(overrides: Partial<Hymn> = {}): Hymn {
  return {
    id: 47,
    title: "Amazing Grace",
    number: 47,
    language: "English",
    content: "",
    verses: ["Amazing grace, how sweet the sound"],
    chorus: undefined,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  };
}

let warnSpy: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  mockDeletedUris.length = 0;
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockedPrintToFileAsync.mockResolvedValue({
    uri: "file:///cache/print/random-uuid.pdf",
    numberOfPages: 1,
  });
  mockedPrintAsync.mockResolvedValue(undefined);
  mockedIsAvailableAsync.mockResolvedValue(true);
  mockedShareAsync.mockResolvedValue(undefined);
});

afterEach(() => {
  warnSpy.mockRestore();
  jest.restoreAllMocks();
});

describe("createHymnPdfFile", () => {
  it("renders the HTML sheet and returns a friendly cache filename", async () => {
    const uri = await createHymnPdfFile(makeHymn());

    expect(uri).toBe("file:///cache/Hymn-47-Amazing-Grace.pdf");
    expect(mockedPrintToFileAsync).toHaveBeenCalledTimes(1);
    const arg = mockedPrintToFileAsync.mock.calls[0]?.[0] as { html: string };
    expect(arg.html).toContain("Hymn 47");
    expect(arg.html).toContain("Amazing Grace");
    expect(mockDeletedUris).toEqual(["file:///cache/print/random-uuid.pdf"]);
  });

  it("falls back to expo-print's URI when copying fails", async () => {
    jest.spyOn(File.prototype, "copy").mockImplementation(() => {
      throw new Error("read-only cache");
    });

    const uri = await createHymnPdfFile(makeHymn());

    expect(uri).toBe("file:///cache/print/random-uuid.pdf");
    expect(mockDeletedUris).not.toContain(
      "file:///cache/print/random-uuid.pdf",
    );
    expect(warnSpy).toHaveBeenCalled();
  });
});

describe("printHymnSheet", () => {
  it("opens the native print dialog with the hymn sheet HTML", async () => {
    const result = await printHymnSheet(makeHymn());

    expect(result).toEqual({ ok: true });
    expect(mockedPrintAsync).toHaveBeenCalledWith({
      html: expect.stringContaining("Hymn 47"),
    });
  });

  it("treats closing the iOS print dialog as a cancellation", async () => {
    mockedPrintAsync.mockRejectedValueOnce(new Error("Printing did not complete"));

    await expect(printHymnSheet(makeHymn())).resolves.toEqual({
      ok: false,
      reason: "cancelled",
    });
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it("reports real print failures as errors", async () => {
    mockedPrintAsync.mockRejectedValueOnce(new Error("No data to print"));

    await expect(printHymnSheet(makeHymn())).resolves.toEqual({
      ok: false,
      reason: "error",
      message: "No data to print",
    });
  });
});

describe("shareHymnPdf", () => {
  it("shares the named PDF with PDF metadata", async () => {
    const result = await shareHymnPdf(makeHymn());

    expect(result).toEqual({ ok: true });
    expect(mockedShareAsync).toHaveBeenCalledWith(
      "file:///cache/Hymn-47-Amazing-Grace.pdf",
      {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
        dialogTitle: "Share Hymn 47 PDF",
      },
    );
  });

  it("returns unavailable without rendering when file sharing is unsupported", async () => {
    mockedIsAvailableAsync.mockResolvedValueOnce(false);

    await expect(shareHymnPdf(makeHymn())).resolves.toMatchObject({
      ok: false,
      reason: "unavailable",
    });
    expect(mockedPrintToFileAsync).not.toHaveBeenCalled();
    expect(mockedShareAsync).not.toHaveBeenCalled();
  });

  it("returns an error result when PDF rendering fails", async () => {
    mockedPrintToFileAsync.mockRejectedValueOnce(new Error("PDF render failed"));

    await expect(shareHymnPdf(makeHymn())).resolves.toEqual({
      ok: false,
      reason: "error",
      message: "PDF render failed",
    });
    expect(mockedShareAsync).not.toHaveBeenCalled();
  });
});
