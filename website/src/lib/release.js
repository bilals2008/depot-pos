import { site, releasesPage } from "./site";

const API = `https://api.github.com/repos/${site.repo}/releases/latest`;
const CACHE_KEY = "orion-release";

/** Fallback used when the API is rate limited or offline. */
export const fallbackRelease = {
  version: site.version,
  size: null,
  date: null,
  url: releasesPage,
  page: releasesPage,
  assets: { windows: null, macos: null, linux: null },
};

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCache(value) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    /* storage can be blocked; the fetch simply runs again */
  }
}

function pickAsset(assets, test) {
  const asset = assets.find((item) => test(item.name));
  return asset
    ? { url: asset.browser_download_url, size: asset.size, name: asset.name }
    : null;
}

/** Latest GitHub release, turned into only what the page shows. */
export async function fetchLatestRelease() {
  const cached = readCache();
  if (cached) return cached;

  const res = await fetch(API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!res.ok) throw new Error(`GitHub responded ${res.status}`);

  const data = await res.json();
  const assets = data.assets ?? [];

  const platformAssets = {
    windows: pickAsset(assets, (name) => name.endsWith(".exe")),
    macos: pickAsset(assets, (name) => name.endsWith(".dmg")),
    linux: pickAsset(assets, (name) => name.endsWith(".AppImage")),
  };
  const main = platformAssets.windows ?? assets[0];

  const release = {
    version: String(data.tag_name).replace(/^v/, ""),
    size: main?.size ?? null,
    date: data.published_at ?? null,
    url: main?.browser_download_url ?? data.html_url,
    page: data.html_url,
    assets: platformAssets,
  };

  writeCache(release);
  return release;
}

export function formatSize(bytes) {
  if (!bytes) return null;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDate(iso) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
