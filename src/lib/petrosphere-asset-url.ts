/**
 * petrosphere.com.ph DNS is on Vercel. Legacy WordPress media under
 * /wp-content/uploads must be requested as same-origin paths so our
 * App Router proxy can fetch them from the Hostinger origin IP.
 */
export function toProxiedPetrosphereAssetUrl(src: string | null | undefined): string {
  const raw = (src ?? "").trim();
  if (!raw) return "";

  try {
    if (raw.startsWith("/")) {
      return raw.startsWith("//") ? raw : raw;
    }

    const u = new URL(raw);
    if (!/(^|\.)petrosphere\.com\.ph$/i.test(u.hostname)) return raw;

    if (u.pathname.startsWith("/wp-content/uploads/")) {
      return `${u.pathname}${u.search}`;
    }
    if (/^\/(?:news|videos|hero)\//i.test(u.pathname)) {
      return `/media${u.pathname}${u.search}`;
    }
    return `${u.pathname}${u.search}` || raw;
  } catch {
    return raw;
  }
}
