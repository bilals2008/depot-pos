import { useEffect, useState } from "react";

// A new key on purpose: the old site saved "dark" for every visitor, and that
// stale value kept the new light theme hidden. Only a fresh choice counts now.
const STORAGE_KEY = "orion-theme";

function currentTheme() {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

export function useTheme() {
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    setTheme(currentTheme());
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
