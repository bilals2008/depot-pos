import { useState } from "react";
import { IconLayoutDashboard } from "@tabler/icons-react";
import { Section } from "@/components/layout/section";
import { Reveal } from "@/components/ui/reveal";
import { WindowFrame } from "@/components/ui/window-frame";
import { screens } from "@/data/screens";
import { useThemeMode } from "@/lib/use-theme";
import { cn } from "@/lib/utils";

export function Showcase() {
  const [activeId, setActiveId] = useState(screens[0].id);
  const mode = useThemeMode();
  const active = screens.find((screen) => screen.id === activeId);
  const position = screens.findIndex((s) => s.id === active.id) + 1;

  return (
    <Section
      id="screens"
      icon={IconLayoutDashboard}
      eyebrow="Screens"
      title="Every screen the counter uses."
      intro="Six views, one window. Pick one to look inside."
    >
      <div
        role="group"
        aria-label="Choose a screen"
        className="no-scrollbar mx-auto flex max-w-full justify-start gap-1 overflow-x-auto rounded-lg bg-muted p-1 ring-1 ring-inset ring-border sm:max-w-fit sm:flex-wrap sm:justify-center"
      >
        {screens.map((screen) => {
          const isActive = screen.id === activeId;
          return (
            <button
              key={screen.id}
              type="button"
              onClick={() => setActiveId(screen.id)}
              aria-pressed={isActive}
              className={cn(
                "ease-out-strong shrink-0 cursor-pointer rounded-md px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors duration-150",
                isActive
                  ? "bg-card text-foreground shadow-soft"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {screen.label}
            </button>
          );
        })}
      </div>

      <Reveal as="figure" delay={120} className="mx-auto mt-9 max-w-5xl">
        <WindowFrame key={active.id} src={active.image[mode]} alt={active.alt} className="rise" />
        <figcaption className="mt-5 flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1 text-sm">
          <span className="font-medium text-foreground">{active.title}</span>
          <span className="font-mono text-xs text-muted-foreground tabular">
            {String(position).padStart(2, "0")} / {String(screens.length).padStart(2, "0")}
          </span>
        </figcaption>
      </Reveal>
    </Section>
  );
}
