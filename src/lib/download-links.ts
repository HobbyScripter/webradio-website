/**
 * Tracked website download URL.
 *
 * Every website download link uses the same shape: the asset id followed by
 * the allowlisted entry point (`src`). The server stores only allowlisted
 * values (see `download-tracking.ts`), so unknown sources become `unknown`.
 */
export function trackedDownloadHref(assetId: number | string, entryPoint: string): string {
  return `/api/downloads/${encodeURIComponent(String(assetId))}?src=${encodeURIComponent(entryPoint)}`;
}
