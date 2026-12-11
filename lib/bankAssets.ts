/** Live quiz sessions (SSAT full mock ≈ 2.5h+; allow pauses). */
export const BANK_ASSET_TTL_LIVE_SECONDS = 60 * 60 * 12; // 12 hours

/** Signed URLs stored on graded submissions for admin review. */
export const BANK_ASSET_TTL_ARCHIVE_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function normalizeBankAssetPath(assetPath: string | null | undefined): string | null {
  if (!assetPath) return null;
  let path = String(assetPath).replace(/^\/+/, "");
  if (path.startsWith("media/")) path = path.slice("media/".length);
  return path || null;
}
