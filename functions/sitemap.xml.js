// Plan du site pour Google (/sitemap.xml), fabriqué à la demande : suit la liste des chefs op de l'admin (pages cachées exclues).
import { SITE_URL } from "./_middleware.js";

export async function onRequest() {
  const r = await fetch("https://raw.githubusercontent.com/Kinou-DoP/admin/main/data/dps/index.json", { cf: { cacheTtl: 300, cacheEverything: true } });
  if (!r.ok) return new Response("Indisponible", { status: 502 });
  const dps = ((await r.json()).dps || []).filter((d) => !d.hidden && /^[a-z0-9-]+$/.test(d.slug));
  const paths = ["", "cinematographers/", "spotlight/", "fiction/", "contact/"].concat(dps.map((d) => d.slug + "/"));
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths.map((p) => "<url><loc>" + SITE_URL + p + "</loc></url>").join("\n") + "\n</urlset>\n";
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
