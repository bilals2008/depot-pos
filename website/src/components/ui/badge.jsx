import { cn } from "@/lib/utils";

const variants = {
  default: "bg-card text-muted-foreground ring-1 ring-inset ring-border",
  plain: "text-muted-foreground",
};

export function Badge({ children, variant = "default", className }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[0.72rem] font-medium [&_svg]:size-3.5",
        variants[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}
