import { Badge } from "@/components/ui/badge";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";

/** Centered section: small label, serif headline, one line of intro, then content. */
export function Section({ id, icon: Icon, eyebrow, title, intro, className, children }) {
  return (
    <section
      id={id}
      className={cn("relative scroll-mt-20 border-t border-border", className)}
    >
      <div className="mx-auto max-w-6xl px-5 py-16 sm:py-24">
        <Reveal className="mx-auto max-w-2xl text-center">
          <Badge>
            {Icon && <Icon stroke={1.75} />}
            {eyebrow}
          </Badge>
          <h2 className="mt-5 text-[clamp(1.9rem,4.2vw,3rem)] leading-[1.05] text-foreground">
            {title}
          </h2>
          {intro && (
            <p className="mx-auto mt-4 max-w-xl text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
              {intro}
            </p>
          )}
        </Reveal>

        <Reveal delay={90} className="mt-12 sm:mt-16">
          {children}
        </Reveal>
      </div>
    </section>
  );
}
