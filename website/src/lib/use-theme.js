import { useEffect, useState } from "react";

// A new key on purpose: the old site saved "dark" for every visitor, and that
// stale value kept the new light theme hidden. Only a fresh choice counts now.
const STORAGE_KEY = "orion-theme";

function readMode() {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/** Current mode, kept in step when the toggle changes the html class. */
export function useThemeMode() {
  const [mode, setMode] = useState(readMode);

  useEffect(() => {
    const observer = new MutationObserver(() => setMode(readMode()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  return mode;
}

export function useTheme() {
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    setTheme(readMode());
  }, []);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;

    root.classList.toggle("dark", next === "dark");
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", next === "dark" ? "#121110" : "#f8f6f2");

    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* private mode: the choice lasts for this page only */
    }

    setTheme(next);
  }

  return { theme, toggle };
}
