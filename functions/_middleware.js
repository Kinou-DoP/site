// Aperçus de liens (WhatsApp, iMessage, Slack, mail…) : les robots qui fabriquent l'aperçu ne lisent pas le JavaScript, il faut les balises
// Open Graph dans le HTML (Gus 03/12). Image de l'aperçu = la vignette du 1er projet de l'onglet partagé (page d'un chef op, spotlight,
// fiction) ou de la bande ; elle suit les changements (lue dans les données à chaque visite, mise en cache 5 min).
//   - /<chef-op>[/<onglet>[/<film>]], /spotlight/…, /fiction/…, /contact/, /cinematographers/ : le site lui-même avec ses balises et son texte (seoPage) ;
//   - /b/<code> : la page des bandes, avec les balises ajoutées (bande sans mot de passe seulement : sinon rien n'est révélé).
// Les règles de choix du film (onglets, ordre, fiction new / soon / past) reprennent celles de assets/js/app.js (register, spotToDP, ficToDP).
const DATA = "https://raw.githubusercontent.com/Kinou-DoP/admin/main/data/";
const NOUS = "https://d3toxii6rvamjf.cloudfront.net/";
const TTL = 300;

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const catSlug = (c) => String(c).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const filmSlug = (p) => catSlug(String(p.title || "").normalize("NFD").replace(/[̀-ͯ]/g, "")) || String(p.slate || "");

async function getJSON(path) {
  const r = await fetch(DATA + path, { cf: { cacheTtl: TTL, cacheEverything: true } });
  if (!r.ok) throw new Error(r.status + " " + path);
  return r.json();
}

// Image de Slate → sa copie chez nous (vignette 800 px, même chemin que l'original) ; Slate n'est qu'un repli (jamais écrit dans les données).
function ourImage(u) {
  u = String(u || ""); if (!u) return "";
  try {
    const m = /^https:\/\/images\.slatecdn\.net\/[^\/]+\/(?:[a-z]+:[^\/]+\/)*([\w\/.%~=+-]+)(?:\?.*)?$/i.exec(u);
    if (m) {
      let b = m[1].replace(/\.[a-z0-9]+$/i, "").replace(/\//g, "").replace(/-/g, "+").replace(/_/g, "/"); b += "=".repeat((4 - b.length % 4) % 4);
      const p = /(kinou\/production\/.+)\.[a-z0-9]+$/i.exec(decodeURIComponent(new URL(atob(b)).pathname));
      if (p) return NOUS + "thumbs/" + p[1].split("/").map(encodeURIComponent).join("/") + "-800.webp";
    }
  } catch (e) {}
  return /^https?:/.test(u) ? u : "";
}

function ficOut(d) { // même règle que le site : « soon » passe en « new » le jour de la sortie dès 9 h (heure de Paris)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return false;
  let now; try { now = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).format(new Date()); } catch (e) { now = new Date().toISOString().slice(0, 13).replace("T", " "); }
  const day = now.slice(0, 10), h = +now.slice(11, 13);
  return day > d || (day === d && h >= 9);
}
const ficStatus = (o) => { const st = (o && o.status) || "past"; return st === "soon" && ficOut(o.date) ? "new" : st; };

// Fiche → { categories, clips: [{ title, slate, img, cat, featured, featuredOrder }] } (même forme que register() du site, sans le reste).
function fromDP(d) { return { categories: d.categories || [], clips: d.clips || [], ov: d.overrides || {} }; }
function fromSpot(s) {
  const up = (x) => String(x).trim().toUpperCase(), cats = (s.categories || ["COMMERCIAL", "MUSIC VIDEO", "ART VIDEO"]).map(up), clips = [];
  (s.films || []).forEach((f, i) => {
    const fc = (f.cats || []).map(up).map((c) => c === "ART FILM" ? "ART VIDEO" : c), mine = cats.filter((c) => fc.indexOf(c) > -1);
    (mine.length ? mine : [""]).forEach((c, k) => { const e = { title: f.title, slate: f.slate, img: f.img, cat: c }; if (!k) { e.featured = true; e.featuredOrder = i + 1; } clips.push(e); });
  });
  return { categories: ["FEATURED"].concat(cats), clips, ov: s.overrides || {} };
}
function fromFic(s) {
  const ov = s.overrides || {}, clips = [], keepNew = {}, FIC_ALL = { "FEATURE FILM": "FEATURE FILMS", "SHORT FILM": "SHORT FILMS" }, GENRES = ["FEATURE FILM", "SERIES", "DOCUMENTARY", "SHORT FILM"];
  (s.films || []).map((f, i) => ({ f, i, d: (ov[f.slate] || {}).date || "9999" })).filter((x) => ficStatus(ov[x.f.slate]) === "new")
    .sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : a.i - b.i).slice(0, 9).forEach((x) => { keepNew[x.f.slate] = true; });
  (s.films || []).forEach((f, i) => {
    const o = ov[f.slate] || {}; let st = ficStatus(o); if (st === "new" && !keepNew[f.slate]) st = "past";
    const base = { title: f.title, slate: f.slate, img: f.img }, add = (c, x) => clips.push(Object.assign({}, base, { cat: c }, x || {}));
    const g = String(o.genre || "").toUpperCase(); if (FIC_ALL[g]) add(FIC_ALL[g]);
    if (st === "new") add("", { featured: true, featuredOrder: i + 1 }); else if (st === "soon") add("COMING SOON"); else { add("PAST RELEASES"); if (o.genre) add(String(o.genre).toUpperCase()); }
  });
  const used = {}; clips.forEach((c) => { used[c.cat] = true; });
  const cats = ["FEATURED", "COMING SOON", "PAST RELEASES"].concat(GENRES.filter((g) => used[g])).concat(Object.keys(FIC_ALL).map((g) => FIC_ALL[g]).filter((c) => used[c]));
  return { categories: cats, clips, ov };
}

// Films de l'onglet (même ordre que tabFilms du site). tab = adresse de l'onglet (« fashion »), vide = FEATURED.
function tabClips(d, tab, fic) {
  const want = String(tab || "").toLowerCase();
  let cat = "FEATURED";
  if (want && want !== "featured" && want !== "all") {
    cat = d.categories.filter((c) => catSlug(c) === want)[0];
    if (!cat) return null; // onglet inconnu (about, mode d'affichage…)
  }
  let l = d.clips.filter((c) => (cat === "FEATURED" ? c.featured : c.cat === cat) && !(d.ov[c.slate] && d.ov[c.slate].hidden));
  if (cat === "FEATURED") { l.sort((a, b) => (a.featuredOrder || 0) - (b.featuredOrder || 0)); const seen = {}; l = l.filter((p) => { const k = p.slate || "t" + p.title; if (seen[k]) return false; seen[k] = 1; return true; }); }
  if (fic && cat === "COMING SOON") l.reverse();
  return l;
}

// Vignette d'un film comme sur le site : celle de la fiche, corrigée par l'admin (overrides), puis par le video club (edits.json).
function thumbOf(c, d, edits) {
  const ov = d.ov[c.slate] || {}, e = (edits && (edits["s" + c.slate] || edits[c.slate])) || {};
  return ourImage(e.img || ov.img || c.img);
}

// ---- Référencement (Gus 28/12) : chaque page du site est une vraie page (celle du site, index.html), avec son titre, sa description, son
// adresse de référence sur kinou.fr et, pour les robots sans JavaScript, son texte (bio, films, liens). Fabriquée à la demande
// depuis les données de l'admin : toujours à jour. (Les <slug>/index.html de tools/share-pages.mjs ne servent plus qu'à GitHub Pages.)
export const SITE_URL = "https://kinou.fr/";
const STATIC = { spotlight: "Spotlight", fiction: "Fiction", contact: "Contact", cinematographers: "Cinematographers" };
const DESC = {
  spotlight: "A selection of commercials, music videos and art films shot by the cinematographers represented by kinou.",
  fiction: "Feature films, series, documentaries and short films shot by the cinematographers represented by kinou.",
  contact: "Contact kinou, cinematographers agency based in Paris.",
  cinematographers: "All the directors of photography represented by kinou, cinematographers agency based in Paris."
};
const shortText = (s) => { s = String(s).replace(/\s+/g, " ").trim(); return s.length <= 160 ? s : s.slice(0, 157).replace(/\s+\S*$/, "") + "…"; };
const paragraphs = (b) => [].concat(b || []).map((x) => String(x).trim()).filter(Boolean);

async function seoPage(env, origin, m) {
  const r = await env.ASSETS.fetch(new Request(origin + "/"));
  if (!r.ok) return null;
  const url = SITE_URL + m.path + "/";
  const head = "<title>" + esc(m.title) + "</title>\n" +
    '<meta name="description" content="' + esc(m.desc) + '">\n<meta property="og:site_name" content="kinou">\n<meta property="og:type" content="website">\n' +
    '<meta property="og:title" content="' + esc(m.ogTitle) + '">\n<meta property="og:description" content="' + esc(m.ogDesc || m.desc) + '">\n<meta property="og:url" content="' + esc(url) + '">\n' +
    (m.image ? '<meta property="og:image" content="' + esc(m.image) + '">\n<meta name="twitter:card" content="summary_large_image">\n' : "") +
    '<link rel="canonical" href="' + esc(url) + '">\n' +
    (m.ld ? '<script type="application/ld+json">' + JSON.stringify(m.ld).replace(/</g, "\\u003c") + "</script>\n" : "");
  const page = (await r.text())
    .replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, () => head)
    .replace(/<!--seo-body-->[\s\S]*?<!--\/seo-body-->\n?/, "")
    .replace(/(href|src)="assets\//g, '$1="/assets/')
    .replace(/<body([^>]*)>/, (all) => all + "\n<noscript>" + m.body + "</noscript>");
  return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" } });
}

// ---- Bandes : même déchiffrement que b/index.html (bande sans mot de passe) ----
const b64u8 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function bandFirst(code) { // fichier d'aperçu à part (data/b/<empreinte>.json, 100 000 tours : Cloudflare refuse plus), écrit par l'admin ; vide si mot de passe
  const enc = new TextEncoder(), k = await crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveBits"]);
  const b = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("kinou-bande-og-v1"), iterations: 100000 }, k, 384));
  const id = Array.from(b.slice(0, 16)).map((x) => x.toString(16).padStart(2, "0")).join("");
  const f = await getJSON("b/" + id + ".json");
  const key = await crypto.subtle.importKey("raw", b.slice(16, 48), "AES-GCM", false, ["decrypt"]);
  const d = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64u8(f.iv) }, key, b64u8(f.d))));
  return { title: d.title || "", img: d.jpg || (d.img ? ourImage(d.img) : ""), bundle: false }; // jpg = aperçu JPEG 1200×630 fabriqué par l'admin (WhatsApp ne lit pas le WebP)
}

const origin = (request) => new URL(request.url).origin;

export async function onRequest({ request, next, env }) {
  try {
    const url = new URL(request.url), seg = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const acc = request.headers.get("Accept") || "*/*"; // les robots d'aperçu (WhatsApp, Facebook, Slack…) envoient souvent « */* » et non « text/html » (Gus 16/12 : pas d'image d'aperçu)
    if (request.method !== "GET" || !seg.length || seg[0] === "api" || /\./.test(seg[seg.length - 1]) || !(acc.includes("text/html") || acc.includes("*/*"))) return next();
    // Bande : b/<code>
    if (seg[0] === "b" && /^[a-z0-9]{9}$/i.test(seg[1] || "") && seg.length === 2) {
      let why = ""; const [res, band] = await Promise.all([next(), bandFirst(seg[1].toLowerCase()).catch((e) => { why = String(e && e.message || e).slice(0, 80); return null; })]);
      if (!band || !band.img || band.bundle || !res.ok) { const r = new Response(res.body, res); r.headers.set("X-Apercu", why || (band ? "sans image / bundle / pas ok" : "vide")); return r; }
      const meta = '<meta property="og:site_name" content="kinou"><meta property="og:type" content="website">' + (band.title ? '<meta property="og:title" content="' + esc(band.title) + '">' : "") +
        '<meta property="og:image" content="' + esc(band.img) + '"><meta name="twitter:card" content="summary_large_image">';
      const out = new HTMLRewriter().on("head", { element(e) { e.append(meta, { html: true }); } }).transform(res);
      out.headers.set("Cache-Control", "public, max-age=" + TTL); return out;
    }
    const slug = seg[0].toLowerCase(), tab = (seg[1] || "").toLowerCase(), filmSeg = (seg[2] || "").toLowerCase();
    const multi = slug === "spotlight" || slug === "fiction", listPage = slug === "contact" || slug === "cinematographers";
    let idx = null, dp = null;
    if (!multi && slug !== "contact") idx = await getJSON("dps/index.json");
    const shown = idx ? (idx.dps || []).filter((x) => !x.hidden) : [];
    if (!multi && !listPage) { dp = shown.filter((x) => x.slug === slug)[0]; if (!dp) return next(); }

    const m = { path: slug, image: "", body: "" };
    if (listPage) {
      if (tab) return next();
      m.title = STATIC[slug] + " — kinou"; m.ogTitle = STATIC[slug]; m.ogDesc = "kinou"; m.desc = DESC[slug];
      m.body = "<h1>" + STATIC[slug] + "</h1><p>" + esc(m.desc) + "</p>" +
        (slug === "cinematographers" ? "<ul>" + shown.map((x) => '<li><a href="/' + esc(x.slug) + '/">' + esc(x.name) + "</a></li>").join("") + "</ul>" : "");
    } else {
      const raw = await getJSON(multi ? slug + ".json" : "dps/" + slug + ".json");
      const d = slug === "spotlight" ? fromSpot(raw) : slug === "fiction" ? fromFic(raw) : fromDP(raw);
      const plain = !tab || /^(feed|grid|grille|colonne|about)$/.test(tab);
      const list = tabClips(d, plain ? "" : tab, slug === "fiction");
      // Ancienne adresse Squarespace d'un film (/<chef-op>/<film>) : renvoi vers la page du chef op.
      if (!list) return Response.redirect(origin(request) + "/" + slug + "/", 301);
      let edits = null; try { const e = await getJSON("bibli/edits.json"); edits = e.films || e; } catch (e) {}
      const pick = (filmSeg && list.filter((c) => filmSlug(c) === filmSeg)[0]) || list[0];
      const name = multi ? STATIC[slug] : String(raw.name || dp.name), short = name.split(",")[0];
      const about = raw.about || {}, bio = paragraphs(about.bioEn || about.bio);
      const films = d.clips.filter((c) => !(d.ov[c.slate] && d.ov[c.slate].hidden)).map((c) => String(c.title || "").trim()).filter((x, i, a) => x && a.indexOf(x) === i);
      const thumb = pick ? thumbOf(pick, d, edits) : "";
      const portrait = about.og || about.img, photo = portrait ? (/^https?:/.test(portrait) ? portrait : DATA + "dps/" + portrait) : "";
      m.title = (multi ? name : short + ", cinematographer") + " — kinou";
      m.ogTitle = filmSeg && pick ? (pick.title || name) + " — " + name : name;
      m.ogDesc = multi ? "kinou" : "Cinematographer · kinou";
      m.desc = multi ? DESC[slug] : shortText(bio[0] || name + ", director of photography represented by kinou, cinematographers agency based in Paris.");
      m.image = tab ? thumb : photo || thumb;
      if (!multi) m.ld = { "@context": "https://schema.org", "@type": "Person", name: short, jobTitle: "Director of Photography", url: SITE_URL + slug + "/",
        image: photo || undefined, sameAs: [about.website, about.instagram].filter((x) => /^https?:/.test(x || "")),
        worksFor: { "@type": "Organization", name: "kinou", url: SITE_URL } };
      m.body = "<h1>" + esc(name) + "</h1>" + (multi ? "<p>" + esc(m.desc) + "</p>" : "<p>Cinematographer · kinou</p>" + bio.map((x) => "<p>" + esc(x) + "</p>").join("")) +
        (films.length ? "<h2>Films</h2><ul>" + films.map((x) => "<li>" + esc(x) + "</li>").join("") + "</ul>" : "") + '<p><a href="/cinematographers/">All cinematographers</a></p>';
    }
    const res = await seoPage(env, origin(request), m);
    return res || next();
  } catch (e) { return next(); }
}
