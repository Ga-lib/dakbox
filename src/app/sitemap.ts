import type { MetadataRoute } from "next";
import { appUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/docs", "/signup", "/privacy"].map((path) => ({ url: `${appUrl}${path}` }));
}
