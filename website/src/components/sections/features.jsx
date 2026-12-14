import { useState } from "react";
import {
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconSparkles,
} from "@tabler/icons-react";
import { Section } from "@/components/layout/section";
import { features } from "@/data/features";
import { cn } from "@/lib/utils";

const count = features.length;

export function Features() {
  const [index, setIndex] = useState(0);
  const go = (next) => setIndex((next + count) % count);

  return (
    <Section
      id="features"
      icon={IconSparkles}
      eyebrow="Inside"
      title="Everything the counter needs."
      intro="Selling, stock and the day’s numbers, in one window."
    >
      <div className="mx-auto max-w-4xl">
        <div
          role="group"
          aria-roledescription="carousel"
          aria-label="Features"
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") go(index - 1);
            if (event.key === "ArrowRight") go(index + 1);
          }}
        >
          <div className="overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-border shadow-soft">
            <div
              className="ease-out-strong flex transition-transform duration-500"
              style={{ transform: `translateX(-${index * 100}%)` }}
            >
              {features.map((feature, i) => (
                <article
                  key={feature.title}
                  aria-hidden={i !== index}
                  aria-roledescription="slide"
                  aria-label={`${i + 1} of ${count}`}
                  className="grid w-full shrink-0 gap-8 p-7 sm:p-10 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:gap-12"
                >
                  <div>
                    <span className="inline-flex items-center gap-2 rounded-md bg-muted px-2.5 py-1 text-[0.72rem] font-medium text-muted-foreground ring-1 ring-inset ring-border">
                      <feature.icon className="size-3.5" stroke={1.75} />
                      {feature.eyebrow}
                    </span>
                    <h3 className="mt-5 text-2xl leading-tight text-foreground sm:text-[1.75rem]">
                      {feature.title}
                    </h3>
                    <p className="mt-3 text-pretty text-sm leading-relaxed text-muted-foreground sm:text-[0.95rem]">
                      {feature.body}
                    </p>
                  </div>

                  <ul className="flex flex-col gap-3.5 lg:border-s lg:border-border lg:ps-10">
                    {feature.bullets.map((bullet) => (
                      <li
                        key={bullet}
                        className="flex items-start gap-3 text-sm text-foreground"
                      >
                        <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-muted text-foreground ring-1 ring-inset ring-border">
                          <IconCheck className="size-2.5" stroke={3} />
                        </span>
                        {bullet}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-7 flex items-center justify-center gap-4">
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Previous feature"
            className="ease-out-strong grid size-9 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground ring-1 ring-inset ring-border transition-colors duration-150 hover:bg-muted hover:text-foreground active:scale-[0.96]"
          >
            <IconArrowLeft className="size-4" stroke={2} />
          </button>

          <div className="flex items-center gap-1.5">
            {features.map((feature, i) => (
              <button
                key={feature.eyebrow}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Go to ${feature.eyebrow}`}
                aria-current={i === index}
                className="ease-out-strong group grid h-8 place-items-center px-2"
              >
                <span
                  className={cn(
                    "block h-1 rounded-full transition-all duration-200",
                    i === index
                      ? "w-5 bg-foreground"
                      : "w-1 bg-border group-hover:bg-muted-foreground",
                  )}
                />
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Next feature"
            className="ease-out-strong grid size-9 shrink-0 place-items-center rounded-lg bg-card text-muted-foreground ring-1 ring-inset ring-border transition-colors duration-150 hover:bg-muted hover:text-foreground active:scale-[0.96]"
          >
            <IconArrowRight className="size-4" stroke={2} />
          </button>
        </div>
      </div>
    </Section>
  );
}
