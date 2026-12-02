/**
 * petrosphere.com.ph DNS is on Vercel. Legacy WordPress media under
 * /wp-content/uploads must be requested as same-origin paths so our
 * App Router proxy can fetch them from the Hostinger origin IP.
 *
 * WordPress/Bunny often stores lazy placeholders as SVG data-URIs with
 * a `bv-img-url` attribute pointing at the real upload (sometimes via
 * `/al_opt_content/IMAGE/...`). Unwrap those to a clean uploads path.
 */

function unwrapOptimizerPath(pathname: string): string {
  const m = pathname.match(
    /\/wp-content\/uploads\/al_opt_content\/IMAGE\/[^/]+\/wp-content\/uploads\/(.+?)(?:\.bv\.webp)?$/i,
  );
  if (m?.[1]) return `/wp-content/uploads/${m[1]}`;
  if (pathname.endsWith(".bv.webp")) return pathname.replace(/\.bv\.webp$/i, "");
  return pathname;
}

function decodeLazySvgDataUri(src: string): string | null {
  const m = src.match(/^data:image\/svg\+xml;base64,(.+)$/i);
  if (!m?.[1]) return null;
  try {
    const svg = Buffer.from(m[1], "base64").toString("utf8");
    const url = svg.match(/bv-img-url="([^"]+)"/i)?.[1]?.replace(/&amp;/g, "&");
    return url || null;
  } catch {
    return null;
  }
}

export function toProxiedPetrosphereAssetUrl(src: string | null | undefined): string {
  let raw = (src ?? "").trim();
  if (!raw) return "";

  if (raw.startsWith("data:image/svg+xml")) {
    const nested = decodeLazySvgDataUri(raw);
    if (!nested) return "/logos/petrosphere.svg";
    raw = nested;
  }

  try {
    if (raw.startsWith("/") && !raw.startsWith("//")) {
      if (raw.startsWith("/wp-content/uploads/")) return unwrapOptimizerPath(raw);
      return raw;
    }

    const u = new URL(raw);
    if (!/(^|\.)petrosphere\.com\.ph$/i.test(u.hostname)) return raw;

    if (u.pathname.startsWith("/wp-content/uploads/")) {
      return unwrapOptimizerPath(`${u.pathname}${u.search}`).split("?")[0] || unwrapOptimizerPath(u.pathname);
    }
    if (/^\/(?:news|videos|hero)\//i.test(u.pathname)) {
      return `/media${u.pathname}${u.search}`;
    }
    return `${u.pathname}${u.search}` || raw;
  } catch {
    return raw;
  }
}
