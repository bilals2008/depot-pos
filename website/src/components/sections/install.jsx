import {
  IconBrandApple,
  IconBrandLinux,
  IconBrandWindows,
  IconDownload,
} from "@tabler/icons-react";
import { Section } from "@/components/layout/section";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { formatSize } from "@/lib/release";

const platforms = [
  {
    id: "windows",
    name: "Windows",
    meta: "Windows 10 or 11 · 64-bit",
    icon: IconBrandWindows,
  },
  {
    id: "macos",
    name: "macOS",
    meta: "Universal · Apple silicon and Intel",
    icon: IconBrandApple,
  },
  {
    id: "linux",
    name: "Linux",
    meta: "AppImage · deb and rpm",
    icon: IconBrandLinux,
  },
];

export function Install({ release }) {
  return (
    <Section
      id="install"
      icon={IconDownload}
      eyebrow="Download"
      title="Get it on your machine."
      intro="Windows, macOS and Linux. One release, three installers."
    >
      <div className="mx-auto grid max-w-4xl items-stretch gap-3 sm:grid-cols-3 sm:gap-4">
        {platforms.map((platform, index) => {
          const size = formatSize(release.assets?.[platform.id]?.size);

          return (
            <Reveal
              key={platform.id}
              delay={index * 80}
              className="flex flex-col rounded-xl bg-card p-5 text-center ring-1 ring-inset ring-border shadow-soft transition-shadow duration-200 hover:shadow-frame sm:p-7"
            >
              <span className="mx-auto grid size-12 place-items-center rounded-lg bg-muted text-foreground ring-1 ring-inset ring-border">
                <platform.icon className="size-6" stroke={1.5} />
              </span>

              <p className="mt-5 text-[0.95rem] font-semibold text-foreground">
                {platform.name}
              </p>

              {/* Two lines are reserved, so every card keeps the same height. */}
              <p className="mt-1 min-h-[2.5rem] text-xs leading-relaxed text-muted-foreground">
                {platform.meta}
              </p>

              <p className="mt-1 inline-flex items-center justify-center gap-1.5 font-mono text-[0.68rem] uppercase tracking-[0.08em] text-muted-foreground">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
                {size ? `v${release.version} · ${size}` : `v${release.version}`}
              </p>

              <div className="mt-auto pt-5">
                <Button
                  as="a"
                  href={`/thank-you?platform=${platform.id}`}
                  size="md"
                  className="w-full"
                >
                  <IconDownload stroke={2} />
                  Download
                </Button>
              </div>
            </Reveal>
          );
        })}
      </div>

      <p className="mt-7 text-center text-xs text-muted-foreground">
        <span className="tabular">v{release.version}</span> · Free · No account ·{" "}
        <a
          href="/download"
          className="py-1 underline-offset-4 transition-colors hover:text-foreground hover:underline"
        >
          Install details
        </a>
      </p>
    </Section>
  );
}
