import {
  IconArrowRight,
  IconBrandWindows,
  IconDatabase,
  IconDownload,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { WindowFrame } from "@/components/ui/window-frame";
import { formatSize } from "@/lib/release";
import { useThemeMode } from "@/lib/use-theme";
import { site } from "@/lib/site";

export function Hero({ release }) {
  const size = formatSize(release.size);
  const mode = useThemeMode();

  return (
    <section id="top" className="border-b border-border">
      <div className="mx-auto max-w-6xl px-5 pb-16 pt-14 sm:pb-20 sm:pt-20">
        <div className="flex flex-col items-center text-center">
          <a
            href="/download"
            className="rise group inline-flex items-center gap-2 rounded-md bg-card px-3 py-1.5 text-[0.78rem] text-muted-foreground ring-1 ring-inset ring-border transition-colors hover:text-foreground"
          >
            <span className="size-1.5 rounded-full bg-success" />
            Version {release.version} is out
            <IconArrowRight
              className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
              stroke={1.75}
            />
          </a>

          <h1 className="rise mt-7 max-w-3xl text-[clamp(2.4rem,6vw,4.5rem)] leading-[0.98] text-foreground">
            The till that works
            <br className="hidden sm:block" />
            when the internet doesn&rsquo;t.
          </h1>

          <p className="rise mt-6 max-w-xl text-pretty text-[0.95rem] leading-relaxed text-muted-foreground sm:text-base">
            A desktop point of sale for small shops. Barcode checkout, live stock
            and daily reports, kept on your own machine. In English or Urdu.
          </p>

          <div className="rise mt-8 flex w-full flex-col items-center gap-2.5 sm:w-auto sm:flex-row">
            <Button as="a" href="/thank-you?platform=windows" size="lg" className="w-full sm:w-auto">
              <IconDownload stroke={2} />
              Download for Windows
            </Button>
            <Button
              as="a"
              href="#screens"
              variant="outline"
              size="lg"
              className="w-full sm:w-auto"
            >
              See the screens
              <IconArrowRight stroke={2} />
            </Button>
          </div>

          <div className="rise mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <IconBrandWindows className="size-3.5" stroke={1.75} />
              Windows 10 &amp; 11
            </span>
            <span aria-hidden="true" className="size-1 rounded-full bg-border" />
            <span className="inline-flex items-center gap-1.5">
              <IconDatabase className="size-3.5" stroke={1.75} />
              Data stays local
            </span>
            <span aria-hidden="true" className="size-1 rounded-full bg-border" />
            <span className="tabular">{size ?? "Free"} · No account</span>
          </div>
        </div>

        <div className="rise mx-auto mt-12 max-w-5xl sm:mt-16">
          <WindowFrame
            src={`/screenshots/${mode}/dashboard.avif`}
            alt={`${site.name} home screen with shortcuts to a new sale, returns, inventory, sales history, reports and stock history`}
          />
        </div>
      </div>
    </section>
  );
}
