import { useEffect, useState } from "react";
import {
  IconBrandGithub,
  IconDownload,
  IconMenu2,
  IconX,
} from "@tabler/icons-react";
import { site } from "@/lib/site";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils";

const links = [
  { label: "Screens", href: "/#screens" },
  { label: "Features", href: "/#features" },
  { label: "Install", href: "/#install" },
];

export function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "ease-out-strong sticky top-0 z-50 border-b transition-[background-color,border-color] duration-200",
        scrolled
          ? "border-border bg-background/85 backdrop-blur-xl"
          : "border-transparent bg-background",
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <a href="/" className="flex items-center gap-2.5" aria-label={`${site.name} home`}>
          <span className="grid size-8 place-items-center rounded-lg bg-muted text-foreground ring-1 ring-inset ring-border">
            <Logo className="size-4" />
          </span>
          <span className="flex items-baseline gap-2">
            <span className="text-[0.95rem] font-semibold tracking-tight text-foreground">
              {site.name}
            </span>
            <span className="font-mono text-[0.68rem] text-muted-foreground tabular">
              v{site.version}
            </span>
          </span>
        </a>

        <nav aria-label="Sections" className="hidden items-center gap-1 md:flex">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="ease-out-strong rounded-md px-3 py-1.5 text-[0.82rem] font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1">
          <a
            href={`https://github.com/${site.repo}`}
            target="_blank"
            rel="noreferrer"
            aria-label="Source on GitHub"
            title="Source on GitHub"
            className="ease-out-strong hidden size-8 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground sm:inline-flex"
          >
            <IconBrandGithub className="size-4" stroke={1.75} />
          </a>

          <ThemeToggle />

          <Button as="a" href="/download" size="sm" className="ms-1 hidden sm:inline-flex">
            <IconDownload stroke={2} />
            Download
          </Button>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label="Toggle menu"
            className="ease-out-strong inline-flex size-8 items-center justify-center rounded-md text-muted-foreground ring-1 ring-inset ring-border transition-colors duration-150 hover:bg-muted hover:text-foreground md:hidden"
          >
            {open ? <IconX className="size-4" stroke={2} /> : <IconMenu2 className="size-4" stroke={2} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-border bg-background md:hidden">
          <nav aria-label="Sections" className="mx-auto max-w-6xl px-4 py-3">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="block rounded-md px-2 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
            <Button as="a" href="/download" size="md" className="mt-2 w-full">
              <IconDownload stroke={2} />
              Download for Windows
            </Button>
          </nav>
        </div>
      )}
    </header>
  );
}
