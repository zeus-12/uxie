import { Button } from "../../ui/button";
import { cn } from "../../../lib/utils";
import {
  autoUpdate,
  offset,
  shift,
  size,
  useFloating,
} from "@floating-ui/react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useOnClickOutside } from "usehooks-ts";

const TOOLBAR_GAP = 12;
const VIEWPORT_PADDING = 8;

type Alignment = "trigger" | "toolbar";

function anchorRect(trigger: HTMLElement, align: Alignment): DOMRect {
  const triggerRect = trigger.getBoundingClientRect();
  const toolbarRect =
    trigger.closest("[data-toolbar-surface]")?.getBoundingClientRect() ??
    triggerRect;
  const horizontal = align === "toolbar" ? toolbarRect : triggerRect;
  return new DOMRect(
    horizontal.x,
    toolbarRect.y,
    horizontal.width,
    toolbarRect.height,
  );
}

export const ToolbarPopover = ({
  open,
  onOpenChange,
  label,
  triggerLabel = label,
  trigger,
  triggerClassName,
  align = "trigger",
  alignOffset = 0,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  triggerLabel?: string;
  trigger: ReactNode;
  triggerClassName?: string;
  align?: Alignment;
  alignOffset?: number;
  className?: string;
  children: ReactNode;
}) => {
  const triggerRef = useRef<HTMLButtonElement>(null);

  const { refs, floatingStyles } = useFloating({
    open,
    placement: "top-end",
    middleware: [
      offset({ mainAxis: TOOLBAR_GAP, crossAxis: alignOffset }),
      shift({ padding: VIEWPORT_PADDING }),
      size({
        padding: VIEWPORT_PADDING,
        apply({ availableWidth, elements }) {
          elements.floating.style.maxWidth = `${availableWidth}px`;
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });

  useEffect(() => {
    const triggerElement = triggerRef.current;
    if (!triggerElement) return;
    refs.setReference({
      getBoundingClientRect: () => anchorRect(triggerElement, align),
      contextElement: triggerElement,
    });
  }, [refs, align]);

  useOnClickOutside(refs.floating as RefObject<HTMLElement>, (event) => {
    if (!open || triggerRef.current?.contains(event.target as Node)) return;
    onOpenChange(false);
  });

  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onOpenChangeRef.current(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="flex h-full w-full items-center justify-center">
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="xs"
        className={cn("block", triggerClassName)}
        aria-label={triggerLabel}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          onOpenChange(!open);
        }}
      >
        {trigger}
      </Button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12, ease: "easeOut" }}
            className={cn(
              "z-[99] cursor-default overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg",
              className,
            )}
            ref={refs.setFloating}
            style={floatingStyles}
            data-surface="floating"
            role="dialog"
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
