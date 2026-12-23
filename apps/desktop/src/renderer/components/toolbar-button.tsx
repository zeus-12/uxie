import type { ComponentPropsWithoutRef } from "react";
import { cn } from "@uxie/shared/lib/utils";

export function ToolbarButton({
  label,
  className,
  ...props
}: { label: string } & Omit<
  ComponentPropsWithoutRef<"button">,
  "aria-label" | "title"
>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "app-no-drag inline-flex size-8 shrink-0 items-center justify-center rounded-full text-foreground/75 outline-none hover:bg-foreground/10 active:bg-foreground/15 focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    />
  );
}
