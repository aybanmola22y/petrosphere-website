import { NextResponse } from "next/server";

import { fetchHostingerPath, getHostingerFetchHostname } from "@/lib/hostinger-origin";

export const runtime = "nodejs";
export const maxDuration = 60;

type Ctx = { params: Promise<{ path: string[] }> };

function guessContentType(filename: string, upstream?: string | null): string {
  if (upstream && !/text\/plain|text\/html/i.test(upstream)) return upstream;
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

/** Proxy legacy WordPress uploads from Hostinger (domain DNS is on Vercel). */
export async function GET(req: Request, ctx: Ctx) {
  const { path: parts } = await ctx.params;
  if (!parts?.length) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (parts.some((p) => !p || p === "." || p === ".." || p.includes("\\") || p.includes("\0"))) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const filename = parts.join("/");
  if (!/^[a-zA-Z0-9._\-/]+$/.test(filename)) {
    return NextResponse.json({ error: "Invalid path" }, { status: 400 });
  }

  const range = req.headers.get("range");

  try {
    const upstream = await fetchHostingerPath(`/wp-content/uploads/${filename}`, {
      range,
    });

    const asText =
      upstream.body.length < 64 ? upstream.body.toString("utf8").trim() : "";
    if (
      (upstream.status >= 300 && upstream.status < 400 && /redirecting/i.test(asText)) ||
      asText === "Redirecting..." ||
      /^redirecting/i.test(asText)
    ) {
      return NextResponse.json(
        {
          error:
            "WordPress media proxy hit Vercel instead of Hostinger. Set HOSTINGER_UPLOAD_ORIGIN / HOSTINGER_ORIGIN_IP on Vercel.",
          hint: `Expected Hostinger IP fetch; resolved host was checked as ${getHostingerFetchHostname()}`,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (upstream.status >= 400) {
      return NextResponse.json(
        { error: "Upload not found on Hostinger" },
        { status: upstream.status === 404 ? 404 : 502 },
      );
    }

    const contentType = guessContentType(filename, upstream.headers.get("content-type"));
    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      Vary: "Range",
    };

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) headers["Content-Length"] = contentLength;
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) headers["Content-Range"] = contentRange;

    return new NextResponse(new Uint8Array(upstream.body), {
      status: upstream.status === 206 ? 206 : 200,
      headers,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Proxy failed";
    return NextResponse.json(
      { error: msg },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
