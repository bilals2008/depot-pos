import { cn } from "@/lib/utils";

const variants = {
  primary:
    "bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_1px_2px_rgb(35_31_25/0.16)] hover:bg-primary/92",
  outline:
    "bg-card text-foreground shadow-[0_1px_2px_rgb(35_31_25/0.06)] ring-1 ring-inset ring-border hover:bg-muted",
  ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
};

const sizes = {
  sm: "h-8 gap-1.5 px-3 text-[0.8rem]",
  md: "h-9 gap-1.5 px-4 text-[0.85rem]",
  lg: "h-11 gap-2 px-6 text-[0.95rem]",
};

export function Button({
  as: Tag = "button",
  variant = "primary",
  size = "md",
  className,
  ...props
}) {
  return (
    <Tag
      className={cn(
        "ease-out-strong inline-flex cursor-pointer select-none items-center justify-center rounded-lg font-medium whitespace-nowrap transition-[background-color,color,box-shadow,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-background [&_svg]:size-4 [&_svg]:shrink-0 disabled:pointer-events-none disabled:opacity-45",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
