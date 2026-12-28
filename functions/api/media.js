// GET /api/media?u=<vidéo sur le CloudFront de Slate>[&dl=<nom du fichier>] (Gus 22/11)
// - sans dl : la vidéo relue avec l'autorisation CORS, pour que l'admin puisse en capturer une image (vignette d'une bande) ;
// - avec dl : téléchargement direct (Content-Disposition: attachment) depuis la page d'une bande, sans ouvrir d'onglet.
// Seules les vidéos de notre CloudFront Slate sont acceptées (pas un relais ouvert). Les demandes partielles (Range) sont transmises.
// Depuis le 25/11, tous les fichiers de Slate sont copiés sur NOTRE CloudFront (Amazon), au même chemin : la vidéo est lue chez
// nous d'abord, chez Slate seulement si elle n'y est pas (film ajouté sur Slate depuis la copie). Notre adresse est acceptée aussi.
const OK = /^https:\/\/(d1ko11x0ybxl0h|d3toxii6rvamjf)\.cloudfront\.net\/kinou\/production\/[\w\/.%()~ -]+$/i; // films, images et ORIGINAUX de Slate (tout fichier sous kinou/production/ : chez nous d'abord, puis Slate)
// Masters des films envoyés depuis l'ordinateur (depot/<id>/<nom>) : les originaux, chez nous seulement.
const DEPOT = /^https:\/\/d3toxii6rvamjf\.cloudfront\.net\/depot\/[a-z0-9]+\/[\w.%()~ -]+$/i;
// Films envoyés depuis l'ordinateur et encodés par le robot du video club (Gus 26/11) : chez nous seulement (nous/<id>/…).
const ENC = /^https:\/\/d3toxii6rvamjf\.cloudfront\.net\/nous\/[a-z0-9]{6,32}\/[\w.-]+\.mp4$/;
const SLATE = "https://d1ko11x0ybxl0h.cloudfront.net/", NOUS = "https://d3toxii6rvamjf.cloudfront.net/";
// Extraits importés dans la bibliothèque de l'admin (mp4 déposés dans le dépôt admin) : raw.githubusercontent les sert sans le bon
// type de fichier ; relus ici en video/mp4 pour que tous les navigateurs les jouent.
const OWN = /^https:\/\/raw\.githubusercontent\.com\/Kinou-DoP\/admin\/main\/data\/bibli\/vid\/[\w-]+\.mp4$/;
// Images des projets en images (téléchargement d'une bande, Gus 02/12) : chez nous (CloudFront, images du video club) et chez Slate (images de la page d'un projet).
const IMG = /^https:\/\/(?:(?:d3toxii6rvamjf|d1ko11x0ybxl0h)\.cloudfront\.net\/[\w\/.%~-]+\.(?:jpe?g|png|webp|gif)|images\.slatecdn\.net\/[\w\/.%~=+:-]+|raw\.githubusercontent\.com\/Kinou-DoP\/admin\/main\/data\/(?:bibli\/img|dps\/img)\/[\w\/.-]+\.(?:jpe?g|png|webp))$/i;
// Image de Slate (adresse images.slatecdn.net/<signature>/w:1440/q:100/<chemin de l'original en base64>.webp) : sa copie chez nous (vignette 1600 px, même chemin que l'original), lue d'abord ;
// Slate seulement si elle n'y est pas. Les adresses de Slate contiennent « : » (w:1440) : c'était la cause des téléchargements refusés (400) d'un projet en images.
function ourSlateImage(u) {
  try {
    const m = /^https:\/\/images\.slatecdn\.net\/[^\/]+\/(?:[a-z]+:[^\/]+\/)*([\w\/.%~=+-]+)$/i.exec(u); if (!m) return null;
    let b = m[1].replace(/\.[a-z0-9]+$/i, "").replace(/\//g, "").replace(/-/g, "+").replace(/_/g, "/"); b += "=".repeat((4 - b.length % 4) % 4);
    const raw = atob(b), p = /(kinou\/production\/.+)\.[a-z0-9]+$/i.exec(decodeURIComponent(new URL(raw).pathname)); if (!p) return null;
    return NOUS + "thumbs/" + p[1].split("/").map(encodeURIComponent).join("/") + "-1600.webp";
  } catch (e) { return null; }
}
export async function onRequest({ request }) {
  const q = new URL(request.url).searchParams, u = q.get("u") || "", dl = q.get("dl");
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Range", "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (!OK.test(u) && !OWN.test(u) && !ENC.test(u) && !IMG.test(u) && !DEPOT.test(u)) return new Response("adresse refusée", { status: 400, headers: cors });
  // Un User-Agent est obligatoire : le pare-feu d'Amazon (AWS WAF, règle « aucun agent utilisateur ») bloquait toutes les demandes du relais, qui n'en envoyait pas (403 « Request blocked », constaté le 02/12 dans l'onglet Sécurité de CloudFront).
  const h = { "User-Agent": "KinouRelay/1.0 (+https://kinou.fr)" }, range = request.headers.get("Range");
  if (range) h.Range = range;
  const opts = { headers: h, method: request.method === "HEAD" ? "HEAD" : "GET" };
  let r = null;
  if (OK.test(u)) { // chez nous d'abord, puis Slate
    const chemin = u.replace(SLATE, "").replace(NOUS, "");
    try { r = await fetch(NOUS + chemin, opts); } catch (e) { r = null; }
    if (!r || !r.ok) r = await fetch(SLATE + chemin, opts);
  } else if (/^https:\/\/images\.slatecdn\.net\//i.test(u)) { // image de Slate : notre copie d'abord
    const own = ourSlateImage(u); try { r = own ? await fetch(own, opts) : null; } catch (e) { r = null; }
    if (!r || !r.ok) r = await fetch(u, opts);
  } else r = await fetch(u, opts);
  const out = new Headers(cors);
  ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"].forEach(function (k) { const v = r.headers.get(k); if (v) out.set(k, v); });
  out.set("Cache-Control", "public, max-age=86400");
  if (OWN.test(u)) out.set("Content-Type", "video/mp4");
  if (IMG.test(u) && !r.headers.get("content-type")) out.set("Content-Type", /\.png$/i.test(u) ? "image/png" : /\.jpe?g$/i.test(u) ? "image/jpeg" : "image/webp");
  if (dl) {
    const name = String(dl).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "video";
    const file = /\.\w{2,4}$/.test(name) ? name : name + ".mp4";
    out.set("Content-Disposition", "attachment; filename=\"" + file.replace(/[^\x20-\x7e]/g, "_") + "\"; filename*=UTF-8''" + encodeURIComponent(file));
  }
  return new Response(r.body, { status: r.status, headers: out });
}
