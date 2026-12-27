import type { MetadataRoute } from "next";
import { cacheLife } from "next/cache";
import { briefDays } from "@/lib/store";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("hours");
  const days = await briefDays().catch(() => []);
  return [
    { url: `${SITE}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/docs`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/brief`, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE}/brief/record`, changeFrequency: "daily", priority: 0.6 },
    { url: `${SITE}/vaults`, changeFrequency: "daily", priority: 0.6 },
    { url: `${SITE}/demo`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE}/article`, changeFrequency: "yearly", priority: 0.6 },
    { url: `${SITE}/brand`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/status`, changeFrequency: "always", priority: 0.3 },
    { url: `${SITE}/token`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE}/app`, changeFrequency: "monthly", priority: 0.5 },
    ...days.map((d) => ({ url: `${SITE}/brief/${d}`, lastModified: d, changeFrequency: "yearly" as const, priority: 0.4 })),
  ];
}
