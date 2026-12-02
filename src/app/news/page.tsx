import type { Metadata } from "next";

import { LatestUpdatesSection } from "@/components/sections/LatestUpdatesSection";
import { getCompanyNewsForSite, getCompanyNewsMergedAsync } from "@/lib/site-content";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Company Updates & CSR",
  description:
    "Browse CSR initiatives, partnerships, training milestones, and community engagement from Petrosphere Incorporated.",
};

export default async function Page() {
  // Fresh CMS read so backfills (e.g. full WP import) appear without waiting on stale cache.
  const items = await getCompanyNewsMergedAsync(100, { fresh: true }).catch(() =>
    getCompanyNewsForSite(),
  );

  return (
    <LatestUpdatesSection
      items={items}
      title="All company updates"
      description="CSR, partnerships, training milestones, and community engagement — newest posts first."
      className="min-h-screen border-t-0 pt-28 md:pt-32"
    />
  );
}
