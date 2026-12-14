import { useEffect, useRef } from "react";
import {
  IconArrowLeft,
  IconArrowRight,
  IconBrandApple,
  IconBrandLinux,
  IconBrandWindows,
  IconCheck,
  IconDownload,
  IconExternalLink,
} from "@tabler/icons-react";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { formatSize } from "@/lib/release";

const platforms = {
  windows: { name: "Windows", icon: IconBrandWindows, file: "setup .exe" },
  macos: { name: "macOS", icon: IconBrandApple, file: "dmg" },
  linux: { name: "Linux", icon: IconBrandLinux, file: "AppImage" },
};

const steps = [
  ["The file downloads", "Keep it in your Downloads folder."],
  ["Run the installer", "Windows runs setup. macOS opens the app from the dmg."],
  ["Start selling", "Add products, scan a barcode and take payment."],
];

export function ThankYouPage({ release }) {
  const params = new URLSearchParams(window.location.search);
  const key = platforms[params.get("platform")] ? params.get("platform") : "windows";
  const platform = platforms[key];
  const asset = release.assets?.[key];
  const size = formatSize(asset?.size);
  const started = useRef(false);

  // Begin the file transfer at once. The button below is the manual fallback.
  useEffect(() => {
    if (!asset || started.current) return;
    started.current = true;
    const link = document.createElement("a");
    link.href = asset.url;
    link.download = "";
    link.click();
  }, [asset]);

  return (
    <>
      <Header />

      <main>
        <section className="border-b border-border">
          <div className="mx-auto max-w-3xl px-5 pb-14 pt-14 text-center sm:pt-20">
            <Reveal>
              <Badge>
                <IconCheck stroke={2} />
                {asset ? "Download started" : "Release page"}
              </Badge>

              <h1 className="mt-5 text-[clamp(2.3rem,5.4vw,3.5rem)] leading-[1.02] text-foreground">
                Thank you for choosing Orion Orbit.
              </h1>

              <p className="mx-auto mt-4 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
                {asset
                  ? `${platform.name} version ${release.version} is on its way to your Downloads folder.`
                  : `The ${platform.name} file is on the release page. Open it and pick version ${release.version}.`}
              </p>
            </Reveal>

            <Reveal delay={80} className="mt-8 flex flex-col items-center gap-3">
              {asset ? (
                <Button as="a" href={asset.url} size="lg" className="w-full sm:w-auto">
                  <IconDownload stroke={2} />
                  Download again
                </Button>
              ) : (
                <Button as="a" href={release.page} size="lg" className="w-full sm:w-auto">
                  Open the release page
                  <IconExternalLink stroke={2} />
                </Button>
              )}

              <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular">
                <span className="inline-flex items-center gap-1.5">
                  <platform.icon className="size-3.5" stroke={1.75} />
                  {platform.name}
                </span>
                <span aria-hidden="true">·</span>
                <span>v{release.version}</span>
                {size && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{size}</span>
                  </>
                )}
              </p>
            </Reveal>
          </div>
        </section>

        <section className="border-b border-border">
          <ol className="mx-auto grid max-w-5xl gap-10 px-5 py-14 sm:grid-cols-3 sm:gap-8">
            {steps.map(([title, body], index) => (
              <Reveal
                as="li"
                key={title}
                delay={index * 80}
                className="border-t border-border pt-5 max-sm:first:border-t-0 max-sm:first:pt-0"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[0.68rem] text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </Reveal>
            ))}
          </ol>
        </section>

        <section>
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-5 py-14 text-center">
            <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
              Your shop data stays on this machine. No account, no monthly fee, no
              connection needed.
            </p>

            <div className="flex flex-col items-center gap-3 sm:flex-row">
              <Button as="a" href="/" variant="outline" size="md">
                <IconArrowLeft stroke={2} />
                Back to the site
              </Button>
              <Button as="a" href="/download" variant="ghost" size="md">
                Install details
                <IconArrowRight stroke={2} />
              </Button>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
