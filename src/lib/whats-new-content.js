/**
 * The What's New file, folded into the build.
 *
 * A raw import keeps the notes inside the bundle: there is no request at
 * runtime, nothing to fail offline, and nothing outside the app can change the
 * words between builds. The text is rendered as text, never as HTML.
 */
import whatsNewMarkdown from "../../WHATS_NEW.md?raw";

import {
  latestRelease,
  parseWhatsNew,
  releaseForVersion,
} from "@/lib/whats-new";

export const WHATS_NEW_RELEASES = parseWhatsNew(whatsNewMarkdown);

/** The running version, written into the build from package.json. */
export const APP_VERSION =
  typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : null;

/**
 * The notes to show for this build. A section written for the running version
 * wins; when a build goes out before its notes are added, the newest section
 * is shown instead of an empty window.
 */
export function whatsNewFor(version) {
  return releaseForVersion(WHATS_NEW_RELEASES, version) ?? latestRelease(WHATS_NEW_RELEASES);
}

/** The notes written for exactly this version, or null when there are none. */
export function dueReleaseFor(version) {
  return releaseForVersion(WHATS_NEW_RELEASES, version);
}
