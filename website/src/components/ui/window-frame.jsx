import { cn } from "@/lib/utils";

/** App window chrome around a screenshot. Soft hairline frame, no glow. */
export function WindowFrame({ src, alt, title = "Orion Orbit", className }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl bg-card ring-1 ring-inset ring-border shadow-frame",
        className,
      )}
    >
      <div className="flex items-center gap-1.5 border-b border-border bg-muted/60 px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-window-red" />
        <span className="size-2.5 rounded-full bg-window-yellow" />
        <span className="size-2.5 rounded-full bg-window-green" />
        <span className="ms-3 flex-1 truncate text-center font-mono text-[0.65rem] text-muted-foreground">
          {title}
        </span>
      </div>
      <img
        src={src}
        alt={alt}
        width="1280"
        height="935"
        loading="lazy"
        decoding="async"
        className="block h-auto w-full"
      />
    </div>
  );
}
