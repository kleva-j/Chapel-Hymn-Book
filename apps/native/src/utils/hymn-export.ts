/**
 * Native print / PDF export for hymn sheets.
 *
 * Uses `expo-print` to render the pure HTML builder's output and
 * `expo-sharing` to hand the cached PDF to the system share sheet (which is
 * how iOS offers "Save to Files" and Android offers share/save targets).
 * User-facing helpers (`printHymnSheet`, `shareHymnPdf`) never throw:
 * failures are returned as a tagged result so the screen can show an
 * accessible message instead of crashing. `createHymnPdfFile` rejects if
 * `printToFileAsync` fails.
 */

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";

import type { Hymn } from "../data/models";
import { buildHymnPdfFileName, buildHymnSheetHtml } from "./hymn-sheet";

export type HymnExportResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "unavailable" | "cancelled" | "error";
      readonly message?: string;
    };

function describeError(e: unknown): string | undefined {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === "string" && e.length > 0) return e;
  return undefined;
}

function isPrintCancellation(e: unknown): boolean {
  const message = describeError(e) ?? "";
  return /printing did not (complete|start)|cancel(?:led|ed)/i.test(message);
}

/**
 * Render the hymn sheet to a PDF in the app cache and return a friendly
 * filename when copying succeeds; otherwise fall back to expo-print's own
 * cache URI so export still works if a filesystem copy is unavailable.
 */
export async function createHymnPdfFile(hymn: Hymn): Promise<string> {
  const { uri } = await Print.printToFileAsync({
    html: buildHymnSheetHtml(hymn),
  });
  const source = new File(uri);
  try {
    const destination = new File(Paths.cache, buildHymnPdfFileName(hymn));
    if (destination.exists) destination.delete();
    source.copy(destination);
    try {
      source.delete();
    } catch (cleanupError) {
      // The export already succeeded; don't let a cleanup failure force fallback.
      // eslint-disable-next-line no-console
      console.warn("Could not delete temporary hymn PDF", cleanupError);
    }
    return destination.uri;
  } catch (e) {
    // Keep expo-print's temporary file when fallback returns its URI.
    // eslint-disable-next-line no-console
    console.warn("Could not name exported hymn PDF", e);
    return uri;
  }
}

/**
 * Open the system print dialog with the formatted hymn sheet. On iOS closing
 * the print dialog without printing rejects with "Printing did not complete";
 * that expected cancellation is reported as `cancelled` rather than `error`.
 */
export async function printHymnSheet(hymn: Hymn): Promise<HymnExportResult> {
  try {
    await Print.printAsync({ html: buildHymnSheetHtml(hymn) });
    return { ok: true };
  } catch (e) {
    if (isPrintCancellation(e)) return { ok: false, reason: "cancelled" };
    // eslint-disable-next-line no-console
    console.warn("Print failed", e);
    return { ok: false, reason: "error", message: describeError(e) };
  }
}

/**
 * Generate the PDF and open the system share sheet so the user can save it
 * (e.g. "Save to Files" on iOS) or send it to another app.
 */
export async function shareHymnPdf(hymn: Hymn): Promise<HymnExportResult> {
  if (Platform.OS === "web") {
    return {
      ok: false,
      reason: "unavailable",
      message: "PDF sharing is available on iOS and Android.",
    };
  }
  try {
    const available = await Sharing.isAvailableAsync();
    if (!available) {
      return {
        ok: false,
        reason: "unavailable",
        message: "Sharing files is not available on this device.",
      };
    }
    const uri = await createHymnPdfFile(hymn);
    await Sharing.shareAsync(uri, {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
      dialogTitle: `Share Hymn ${hymn.number} PDF`,
    });
    return { ok: true };
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn("PDF export failed", e);
    return { ok: false, reason: "error", message: describeError(e) };
  }
}
