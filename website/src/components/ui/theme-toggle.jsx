import { IconMoon, IconSun } from "@tabler/icons-react";
import { useTheme } from "@/lib/use-theme";

export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const nextLabel = theme === "dark" ? "Switch to light" : "Switch to dark";

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={nextLabel}
      title={nextLabel}
      className="ease-out-strong inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
    >
      {theme === "dark" ? (
        <IconSun className="size-4" stroke={1.75} />
      ) : (
        <IconMoon className="size-4" stroke={1.75} />
      )}
    </button>
  );
}
