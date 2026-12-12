/**
 * Update check: asks GitHub for the newest published release and compares it
 * with the version this build reports. Nothing is downloaded here; the app
 * only tells the shop that a newer version is ready and opens its page.
 */
import { compareVersions, normalizeVersion } from "@/lib/whats-new";

/** The GitHub repository whose releases are the updates. */
export const UPDATE_REPO = "bilals2008/depot-pos";

/** Where the shop goes to download a newer version. */
export const UPDATE_PAGE = `https://github.com/${UPDATE_REPO}/releases/latest`;

const RELEASE_API = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const LAST_CHECK_KEY = "orion.updates.lastCheck";
const LAST_RESULT_KEY = "orion.updates.lastResult";

/** How long a finished check is reused before the app asks again. */
const FRESH_FOR_MS = 6 * 60 * 60 * 1000;

/** The version this build reports, or null outside a Vite build. */
export function appVersion() {
  return typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : null;
}

/** The time of the last finished check, or null. */
export function lastCheckedAt() {
  try {
    const raw = window.localStorage.getItem(LAST_CHECK_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

/** A stored result, so the page has something to show before a new check. */
export function storedResult() {
  try {
    const raw = window.localStorage.getItem(LAST_RESULT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function formatChecked(timestamp) {
  if (!timestamp) {
    return "Not checked yet";
  }
  return new Date(timestamp).toLocaleString([], {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** The newest published release, or null when the repository has none. */
async function fetchLatestRelease() {
  const response = await fetch(RELEASE_API, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GitHub answered ${response.status}`);
  }
  const data = await response.json();
  return {
    version: normalizeVersion(data.tag_name),
    name: typeof data.name === "string" ? data.name : "",
    notes: typeof data.body === "string" ? data.body : "",
    url: typeof data.html_url === "string" ? data.html_url : UPDATE_PAGE,
    publishedAt: data.published_at ?? null,
  };
}

/**
 * Ask GitHub once and say what it means for this copy of the app.
 *
 * `status` is one of:
 *  - `update`     a newer release is published
 *  - `latest`     this build is the newest release
 *  - `unreleased` no release is published yet
 *  - `error`      the server could not be reached
 */
export async function checkForUpdates({ force = false } = {}) {
  const current = appVersion();
  const remembered = storedResult();
  const checkedAt = lastCheckedAt();
  if (!force && remembered && checkedAt && Date.now() - checkedAt < FRESH_FOR_MS) {
    return remembered;
  }

  let result;
  try {
    const release = await fetchLatestRelease();
    if (!release) {
      result = { status: "unreleased", currentVersion: current, latestVersion: null };
    } else if (!release.version) {
      result = { status: "error", currentVersion: current, latestVersion: null };
    } else if (current && compareVersions(release.version, current) > 0) {
      result = {
        status: "update",
        currentVersion: current,
        latestVersion: release.version,
        name: release.name,
        notes: release.notes,
        url: release.url,
        publishedAt: release.publishedAt,
      };
    } else {
      result = { status: "latest", currentVersion: current, latestVersion: release.version };
    }
  } catch {
    result = { status: "error", currentVersion: current, latestVersion: null };
  }

  const finishedAt = Date.now();
  result.checkedAt = finishedAt;
  result.ok = result.status !== "error";
  try {
    window.localStorage.setItem(LAST_CHECK_KEY, String(finishedAt));
    window.localStorage.setItem(LAST_RESULT_KEY, JSON.stringify(result));
  } catch {
    // Storage can be blocked; the answer is still returned to the caller.
  }
  return result;
}

/** Open a link in the shop's own browser, not inside the app window. */
export async function openExternal(url) {
  if (!url) {
    return;
  }
  if (window.electron?.openUrl) {
    await window.electron.openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** The one line the settings page shows for a finished check. */
export function describeResult(result) {
  switch (result?.status) {
    case "update":
      return `Version ${result.latestVersion} is ready to install.`;
    case "latest":
      return "You are on the newest version.";
    case "unreleased":
      return "No release is published yet.";
    case "error":
      return "Could not reach the update server. Check the internet and try again.";
    default:
      return "Not checked yet";
  }
}
