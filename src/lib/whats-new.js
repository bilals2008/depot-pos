/**
 * What's New: the friendly notes bundled with each release, and the one fact
 * that keeps the automatic popup from repeating.
 *
 * The content lives in `WHATS_NEW.md` at the project root, not in the
 * technical changelog. This module only knows the shape of that file; the
 * build-time import lives in `whats-new-content.js`, so the parser can be
 * checked by Node without a bundler.
 */

/** Where the last version whose notes were offered is remembered. */
export const WHATS_NEW_STORAGE_KEY = "orion.whats-new.v1";

/**
 * The choices an installation leaves behind before this feature existed.
 * A machine with one of these has used the app before, even though it has no
 * remembered version yet. A truly fresh profile has none of them.
 */
const HISTORY_KEYS = ["orion_settings"];

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** `## 0.2.0 — 31 October 2026`, with or without the date. */
const VERSION_HEADING =
  /^##\s+v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)\s*(?:[—–-]\s*(.+))?$/;

/**
 * Read the notes out of the markdown file.
 *
 * The file is written by hand for a reader, not for a markdown renderer: a
 * version heading, optional friendly groups, and one short line per change.
 * Everything else is skipped, and the releases come back newest first.
 */
export function parseWhatsNew(markdown) {
  const releases = [];
  let release = null;
  let section = null;
  let inComment = false;

  for (const raw of markdown.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();

    if (inComment) {
      if (line.includes("-->")) {
        inComment = false;
      }
      continue;
    }
    if (line.startsWith("<!--")) {
      if (!line.includes("-->")) {
        inComment = true;
      }
      continue;
    }
    if (!line) {
      continue;
    }
    // An indented line is a note to a human editor, never a new highlight.
    if (/^\s+/.test(raw)) {
      continue;
    }

    const heading = VERSION_HEADING.exec(line);
    if (heading) {
      const date = (heading[2] ?? "").trim();
      release = { version: heading[1], date: date || null, intro: [], sections: [] };
      releases.push(release);
      section = null;
      continue;
    }

    if (/^#{1,2}\s+/.test(line)) {
      release = null;
      section = null;
      continue;
    }

    if (!release) {
      continue;
    }

    const group = /^###\s+(.+)$/.exec(line);
    if (group) {
      section = { title: plainText(group[1]), items: [] };
      release.sections.push(section);
      continue;
    }

    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      const text = plainText(bullet[1]);
      if (!text) {
        continue;
      }
      if (!section) {
        section = { title: null, items: [] };
        release.sections.push(section);
      }
      section.items.push(text);
      continue;
    }

    if (/^([-*_])\1{2,}$/.test(line) || /^[>|]/.test(line)) {
      continue;
    }

    const text = plainText(line);
    if (text && release.sections.length === 0 && release.intro.length < 3) {
      release.intro.push(text);
    }
  }

  return releases
    .map((item) => ({
      ...item,
      sections: item.sections.filter((group) => group.items.length > 0),
    }))
    .filter((item) => item.intro.length > 0 || item.sections.length > 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** The newest release the file carries, or null when it carries none. */
export function latestRelease(releases) {
  if (releases.length === 0) {
    return null;
  }
  return releases.reduce((newest, item) =>
    compareVersions(item.version, newest.version) > 0 ? item : newest,
  );
}

/** The notes written for exactly this version, or null. */
export function releaseForVersion(releases, version) {
  const wanted = normalizeVersion(version);
  if (!wanted) {
    return null;
  }
  return releases.find((item) => item.version === wanted) ?? null;
}

/**
 * What to do on this launch. No remembered version means a first install, or
 * an install from before this feature existed; both are recorded and left
 * alone. A version older than the remembered one is a downgrade, recorded the
 * same quiet way.
 */
export function whatsNewDecision(currentVersion, seenVersion) {
  const current = normalizeVersion(currentVersion);
  const seen = normalizeVersion(seenVersion);
  if (!current || !seen) {
    return "baseline";
  }
  const order = compareVersions(current, seen);
  if (order === 0) {
    return "none";
  }
  return order > 0 ? "show" : "baseline";
}

/**
 * The startup decision, including the one release that had no version record
 * to compare against: a machine that already carries saved choices gets this
 * release's notes once. A fresh profile stays quiet.
 */
export function whatsNewStartupDecision(currentVersion, seenVersion, usedAppBefore) {
  const decision = whatsNewDecision(currentVersion, seenVersion);
  if (
    decision === "baseline" &&
    !normalizeVersion(seenVersion) &&
    usedAppBefore &&
    normalizeVersion(currentVersion)
  ) {
    return "show";
  }
  return decision;
}

/** Whether this machine carries a saved choice from an earlier run. */
export function hasUsedTheAppBefore() {
  try {
    return HISTORY_KEYS.some((key) => window.localStorage.getItem(key) !== null);
  } catch {
    return false;
  }
}

/** The version whose notes were last offered, or null before any. */
export function loadSeenVersion() {
  try {
    const raw = window.localStorage.getItem(WHATS_NEW_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const value = JSON.parse(raw);
    return typeof value?.version === "string" ? normalizeVersion(value.version) : null;
  } catch {
    return null;
  }
}

/** Remember that this version's notes have been offered. */
export function saveSeenVersion(version) {
  const normalized = normalizeVersion(version);
  if (!normalized) {
    return;
  }
  try {
    window.localStorage.setItem(
      WHATS_NEW_STORAGE_KEY,
      JSON.stringify({ version: normalized }),
    );
  } catch {
    // Storage can be blocked; the popup is still at most one per launch.
  }
}

/** `v1.0.0` and `1.0.0+build` in the one form the file uses. */
export function normalizeVersion(value) {
  const text = (value ?? "").trim().replace(/^v/i, "");
  return VERSION.test(text) ? text : null;
}

/**
 * Semver order, including a prerelease: `1.0.0-rc.1` comes before `1.0.0`.
 * Build metadata is ignored, as it does not change which release is newer.
 */
export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) {
    return 0;
  }
  for (let index = 0; index < 3; index += 1) {
    if (a.core[index] !== b.core[index]) {
      return a.core[index] < b.core[index] ? -1 : 1;
    }
  }

  if (a.prerelease.length === 0 && b.prerelease.length === 0) {
    return 0;
  }
  if (a.prerelease.length === 0) {
    return 1;
  }
  if (b.prerelease.length === 0) {
    return -1;
  }

  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const first = a.prerelease[index];
    const second = b.prerelease[index];
    if (first === undefined) {
      return -1;
    }
    if (second === undefined) {
      return 1;
    }
    const firstNumber = /^\d+$/.test(first);
    const secondNumber = /^\d+$/.test(second);
    if (firstNumber && secondNumber) {
      const difference = Number(first) - Number(second);
      if (difference !== 0) {
        return difference < 0 ? -1 : 1;
      }
    } else if (firstNumber !== secondNumber) {
      return firstNumber ? -1 : 1;
    } else if (first !== second) {
      return first < second ? -1 : 1;
    }
  }
  return 0;
}

function parseVersion(value) {
  const normalized = normalizeVersion(value);
  if (!normalized) {
    return null;
  }
  const withoutBuild = normalized.split("+")[0];
  const dash = withoutBuild.indexOf("-");
  const coreText = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash);
  const prereleaseText = dash === -1 ? "" : withoutBuild.slice(dash + 1);
  const parts = coreText.split(".").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) {
    return null;
  }
  return {
    core: [parts[0], parts[1], parts[2]],
    prerelease: prereleaseText ? prereleaseText.split(".") : [],
  };
}

/** One written line reduced to its words, with the markdown kept out. */
function plainText(line) {
  return line
    .replace(/<!--.*?-->/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
