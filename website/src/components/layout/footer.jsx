import {
  IconArrowUp,
  IconBrandGithub,
  IconBrandLinkedin,
  IconBrandX,
  IconWorld,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { site } from "@/lib/site";
import { Logo } from "@/components/ui/logo";

const icons = {
  GitHub: IconBrandGithub,
  LinkedIn: IconBrandLinkedin,
  X: IconBrandX,
  Portfolio: IconWorld,
};

export function Footer() {
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 520);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-5 py-8 sm:flex-row">
          <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
            <Logo className="me-1 size-4 text-foreground/70" />
            <span>Built by</span>
            <a
              href={site.socials[0].href}
              target="_blank"
              rel="noreferrer"
              className="py-1 font-medium text-foreground transition-colors hover:text-primary"
            >
              {site.author}
            </a>
            <span aria-hidden="true" className="text-border">
              /
            </span>
            <a
              href={site.socials[3].href}
              target="_blank"
              rel="noreferrer"
              className="py-1 transition-colors hover:text-primary"
            >
              Portfolio
            </a>
          </p>

          <div className="flex items-center gap-1">
            {site.socials.map((link) => {
              const Icon = icons[link.label] ?? IconWorld;
              return (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={link.label}
                  title={link.label}
                  className="ease-out-strong grid size-8 place-items-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
                >
                  <Icon className="size-[1.15rem]" stroke={1.75} />
                </a>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <a
              href={`https://github.com/${site.repo}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-foreground"
            >
              <IconBrandGithub className="size-4" stroke={1.75} />
              Source
            </a>
            <a
              href={`https://github.com/${site.repo}/issues`}
              target="_blank"
              rel="noreferrer"
              className="py-1 transition-colors hover:text-foreground"
            >
              Issues
            </a>
            <a
              href={`https://github.com/${site.repo}/releases`}
              target="_blank"
              rel="noreferrer"
              className="py-1 transition-colors hover:text-foreground"
            >
              Releases
            </a>
          </div>
        </div>
      </footer>

      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        aria-label="Back to top"
        className={`ease-out-strong fixed bottom-5 end-5 z-40 grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground shadow-soft transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.96] ${
          showTop
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-3 opacity-0"
        }`}
      >
        <IconArrowUp className="size-5" stroke={2} />
      </button>
    </>
  );
}
