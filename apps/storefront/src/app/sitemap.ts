import type { MetadataRoute } from "next";
import { promoCategories } from "@/config/offer";
import { listProducts, type Product } from "@/lib/api";
import { site } from "@/lib/site";

// Built on each request: at build time the API is not running, so a prebuilt sitemap would miss every product.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = site.url.replace(/\/$/, "");
  const now = new Date();
  const staticPages = ["", "/articles-promotionnels", ...promoCategories.map((c) => `/articles-promotionnels/${c.slug}`), "/sourcing", "/evenements-conseil", "/produits", "/personnaliser", "/offres", "/a-propos", "/contact", "/devis", "/suivi", "/conditions"].map((p) => ({
    url: `${base}${p}`,
    lastModified: now,
    changeFrequency: "weekly" as const,
    priority: p === "" ? 1 : 0.7,
  }));
  let products: Product[] = [];
  try {
    products = await listProducts();
  } catch {
    // API unreachable: publish static pages only; the next request tries again.
    products = [];
  }
  return [
    ...staticPages,
    ...products.flatMap((p) => [
      { url: `${base}/produits/${p.slug}`, lastModified: now, priority: 0.8 },
      { url: `${base}/personnaliser/${p.slug}`, lastModified: now, priority: 0.7 },
    ]),
  ];
}
