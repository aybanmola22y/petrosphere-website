/**
 * Replace WordPress lazy SVG data-URI covers in news_fetched_overrides
 * with real /wp-content/uploads/... paths (served via app proxy).
 *
 * Usage: npx tsx scripts/fix-news-override-images.ts
 */
import fs from "fs";
import path from "path";

import { createClient } from "@supabase/supabase-js";

import { toProxiedPetrosphereAssetUrl } from "../src/lib/petrosphere-asset-url";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvLocal();

type BodyBlock = { type: string; src?: string; [k: string]: unknown };

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL_WEBSITE?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY_WEBSITE?.trim();
  if (!url || !key) throw new Error("Missing CMS Supabase env vars");

  const db = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: rows, error } = await db
    .from("news_fetched_overrides")
    .select("slug,image_src,body,title");
  if (error) throw error;

  let fixed = 0;
  for (const row of rows ?? []) {
    const before = String(row.image_src ?? "");
    const imageSrc = toProxiedPetrosphereAssetUrl(before);
    const body = Array.isArray(row.body)
      ? (row.body as BodyBlock[]).map((block) => {
          if (block.type === "image" && typeof block.src === "string") {
            return { ...block, src: toProxiedPetrosphereAssetUrl(block.src) };
          }
          return block;
        })
      : row.body;

    const changed =
      imageSrc !== before ||
      JSON.stringify(body) !== JSON.stringify(row.body);

    if (!changed) {
      console.log("skip", row.slug.slice(0, 48));
      continue;
    }

    const { error: upErr } = await db
      .from("news_fetched_overrides")
      .update({ image_src: imageSrc, body })
      .eq("slug", row.slug);
    if (upErr) throw upErr;

    fixed += 1;
    console.log(
      "fix",
      row.slug.slice(0, 40),
      "→",
      imageSrc.slice(0, 70),
      "|",
      String(row.title ?? "").slice(0, 36),
    );
  }

  console.log(`\nUpdated ${fixed}/${rows?.length ?? 0} override rows.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
