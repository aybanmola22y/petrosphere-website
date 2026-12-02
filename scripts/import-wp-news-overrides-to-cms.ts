/**
 * Import WordPress company updates into Supabase `news_fetched_overrides`
 * via Hostinger origin (domain DNS is Vercel).
 *
 * Usage: npx tsx scripts/import-wp-news-overrides-to-cms.ts
 */
import fs from "fs";
import path from "path";

import { createClient } from "@supabase/supabase-js";

import type { CompanyNewsItem } from "../src/data/companyNews";
import {
  fetchPetrosphereLatestNews,
  fetchPetrosphereNewsArticleByUrl,
} from "../src/lib/petrosphere-latest-news";
import { canonicalNewsSlug } from "../src/lib/news-slug";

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

const LIMIT = Number(process.env.WP_NEWS_IMPORT_LIMIT ?? "40");

function toDateString(publishedAt: string): string {
  const m = publishedAt.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m?.[1] ?? publishedAt.slice(0, 10);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL_WEBSITE?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY_WEBSITE?.trim();
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL_WEBSITE or SUPABASE_SERVICE_ROLE_KEY_WEBSITE in .env.local",
    );
  }

  console.log(`Fetching up to ${LIMIT} posts from Hostinger WordPress…`);
  const listing = await fetchPetrosphereLatestNews(LIMIT);
  console.log(`Found ${listing.length} listing cards. Hydrating full articles…`);

  const imported: CompanyNewsItem[] = [];

  for (let i = 0; i < listing.length; i++) {
    const card = listing[i]!;
    process.stdout.write(`[${i + 1}/${listing.length}] ${card.title.slice(0, 64)}… `);

    let article = card;
    if (card.externalHref) {
      try {
        article = await fetchPetrosphereNewsArticleByUrl(card.externalHref);
        article = {
          ...article,
          summary: card.summary || article.summary,
          imageSrc: card.imageSrc || article.imageSrc,
          category: card.category || article.category,
        };
      } catch (e) {
        console.warn(`\n  ! article fetch failed, keeping card summary:`, e);
      }
    }

    const slug = canonicalNewsSlug(article.slug);
    imported.push({
      ...article,
      slug,
      external: false,
      externalHref: article.externalHref,
      location: article.location || "Nationwide · Puerto Princesa",
    });
    console.log("ok");
  }

  const db = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const rows = imported.map((item) => ({
    slug: item.slug,
    category: item.category,
    title: item.title,
    published_at: toDateString(item.publishedAt),
    summary: item.summary,
    image_src: item.imageSrc,
    body: item.body,
    external: false,
    external_href: item.externalHref ?? null,
    cta: item.cta ?? null,
    location: item.location ?? null,
  }));

  console.log(`\nUpserting ${rows.length} posts into news_fetched_overrides…`);
  const { error } = await db.from("news_fetched_overrides").upsert(rows, { onConflict: "slug" });
  if (error) throw error;

  console.log("\nDone.");
  console.log(`- Posts in CMS overrides: ${rows.length}`);
  console.log("- Keep PETROSPHERE_WP_NEWS_FETCH=0");
  console.log("- Deploy wp-content proxy so image URLs keep working");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
