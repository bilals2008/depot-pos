import {
  IconBrandApple,
  IconBrandLinux,
  IconBrandWindows,
  IconDownload,
  IconExternalLink,
  IconPlayerPlay,
  IconShieldCheck,
} from "@tabler/icons-react";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { formatDate, formatSize } from "@/lib/release";
import { requirements } from "@/data/features";

const steps = [
  {
    icon: IconDownload,
    title: "Download your installer",
    body: "Windows, macOS or Linux. One file each.",
  },
  {
    icon: IconPlayerPlay,
    title: "Run it",
    body: "Windows setup takes a few seconds. macOS opens the app from the dmg.",
  },
  {
    icon: IconBrandWindows,
    title: "Open the app",
    body: "It starts empty, on this machine. Add products and sell.",
  },
];

export function DownloadPage({ release }) {
  const date = formatDate(release.date);
  const assets = release.assets ?? {};

  const platforms = [
    { id: "windows", name: "Windows", icon: IconBrandWindows, asset: assets.windows },
    { id: "macos", name: "macOS", icon: IconBrandApple, asset: assets.macos },
    { id: "linux", name: "Linux", icon: IconBrandLinux, asset: assets.linux },
  ];
  const meta = [formatSize(assets.windows?.size), date].filter(Boolean);

  return (
    <>
      <Header />

      <main>
        <section className="border-b border-border">
          <div className="mx-auto max-w-3xl px-5 pb-14 pt-14 text-center sm:pt-20">
            <Reveal>
              <Badge>
                <IconDownload stroke={1.75} />
                Windows · macOS · Linux
              </Badge>

              <h1 className="mt-5 text-[clamp(2.3rem,5.4vw,3.5rem)] leading-[1.02] text-foreground">
                Orion Orbit, on your machine.
              </h1>

              <p className="mx-auto mt-4 max-w-md text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
                One installer per platform. No account, no licence key.
              </p>
            </Reveal>

            <Reveal delay={80} className="mt-8 flex flex-col items-center gap-4">
              <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
                {platforms.map((platform) =>
                  platform.asset ? (
                    <Button
                      key={platform.id}
                      as="a"
                      href={platform.asset.url}
                      size="lg"
                      variant={platform.id === "windows" ? "primary" : "outline"}
                      className="w-full sm:w-auto"
                    >
                      <platform.icon stroke={2} />
                      {platform.name}
                    </Button>
                  ) : (
                    <Button
                      key={platform.id}
                      as="a"
                      href={release.page}
                      size="lg"
                      variant="outline"
                      className="w-full sm:w-auto"
                    >
                      <platform.icon stroke={2} />
                      {platform.name}
                    </Button>
                  ),
                )}
              </div>

              <p className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular">
                {meta.map((value) => (
                  <span key={value} className="inline-flex items-center gap-2">
                    {value}
                    <span aria-hidden="true">·</span>
                  </span>
                ))}
                <a
                  href={release.page}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 py-1 underline-offset-4 transition-colors hover:text-foreground hover:underline"
                >
                  All releases
                  <IconExternalLink className="size-3" stroke={1.75} />
                </a>
              </p>
            </Reveal>
          </div>
        </section>

        <section className="border-b border-border">
          <ol className="mx-auto grid max-w-5xl gap-10 px-5 py-14 sm:grid-cols-3 sm:gap-8">
            {steps.map((step, index) => (
              <Reveal
                as="li"
                key={step.title}
                delay={index * 80}
                className="border-t border-border pt-5 max-sm:first:border-t-0 max-sm:first:pt-0"
              >
                <div className="flex items-center gap-3">
                  <step.icon className="size-4 text-foreground" stroke={1.75} />
                  <span className="font-mono text-[0.68rem] text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">{step.title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {step.body}
                </p>
              </Reveal>
            ))}
          </ol>
        </section>

        <section className="border-b border-border">
          <Reveal className="mx-auto max-w-3xl px-5 py-14">
            <div className="flex gap-4 rounded-xl bg-muted/60 p-5 ring-1 ring-inset ring-border">
              <IconShieldCheck className="mt-0.5 size-5 shrink-0 text-foreground" stroke={1.75} />
              <div>
                <p className="text-sm font-medium text-foreground">
                  Your system may warn you the first time.
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  The build is unsigned, so Windows cannot verify its publisher yet. Choose{" "}
                  <span className="text-foreground">More info</span>, then{" "}
                  <span className="text-foreground">Run anyway</span>. On macOS, open the app
                  from the Applications folder once to allow it.
                </p>
              </div>
            </div>

            <dl className="mt-10 grid gap-x-12 sm:grid-cols-2">
              {requirements.map(([term, value]) => (
                <div
                  key={term}
                  className="flex items-baseline justify-between gap-6 border-b border-border py-3"
                >
                  <dt className="font-mono text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground">
                    {term}
                  </dt>
                  <dd className="text-right text-sm text-foreground">{value}</dd>
                </div>
              ))}
            </dl>

            <p className="mt-8 text-center">
              <a
                href={release.page}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                What changed in each version
                <IconExternalLink className="size-3.5" stroke={1.75} />
              </a>
            </p>
          </Reveal>
        </section>
      </main>

      <Footer />
    </>
  );
}
