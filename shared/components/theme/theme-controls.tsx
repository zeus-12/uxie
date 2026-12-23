import { Monitor, Moon, Palette, Sun, type LucideIcon } from "lucide-react";
import {
  forwardRef,
  useId,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import { useMediaQuery } from "usehooks-ts";
import { SMALL_SCREEN_QUERY } from "../../lib/constants";
import {
  MODES,
  PRESET_TOKENS,
  PRESETS,
  type Mode,
  type Preset,
} from "../../lib/theme";
import { cn } from "../../lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "../ui/drawer";
import { useTheme } from "./theme-provider";

const MODE_OPTIONS = {
  light: { label: "Light", icon: Sun },
  dark: { label: "Dark", icon: Moon },
  system: { label: "System", icon: Monitor },
} satisfies Record<Mode, { label: string; icon: LucideIcon }>;

const PRESET_LABELS = {
  default: "Default",
  "tokyo-night": "Tokyo Night",
  "rose-pine": "Rosé Pine",
  kanagawa: "Kanagawa",
  ayu: "Ayu",
} satisfies Record<Preset, string>;

function ThemeSwatch({
  preset,
  className,
}: {
  preset: Preset;
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  return (
    <span
      aria-hidden="true"
      data-theme={PRESET_TOKENS[preset][resolvedTheme]}
      className={cn(
        "inline-flex h-5 w-10 shrink-0 items-center justify-center gap-1 rounded-[5px] bg-background ring-1 ring-inset ring-foreground/20",
        className,
      )}
    >
      <span className="size-2 rounded-full bg-primary" />
      <span className="size-2 rounded-full bg-[hsl(var(--palette-red))]" />
      <span className="size-2 rounded-full bg-[hsl(var(--palette-yellow))]" />
    </span>
  );
}

function ThemeRadioItems() {
  const { mode, preset, setTheme } = useTheme();
  return (
    <>
      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
        Mode
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup value={mode}>
        {MODES.map((option) => {
          const { icon: Icon, label } = MODE_OPTIONS[option];
          return (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              className="gap-2"
              onSelect={() => setTheme({ mode: option })}
            >
              <Icon aria-hidden="true" className="size-4" />
              {label}
            </DropdownMenuRadioItem>
          );
        })}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
        Theme
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup value={preset}>
        {PRESETS.map((option) => (
          <DropdownMenuRadioItem
            key={option}
            value={option}
            className="gap-2.5"
            onSelect={() => setTheme({ preset: option })}
          >
            <ThemeSwatch preset={option} />
            {PRESET_LABELS[option]}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}

export function ThemeMenuSub({ onOpenSheet }: { onOpenSheet: () => void }) {
  const isSmallScreen = useMediaQuery(SMALL_SCREEN_QUERY);

  if (isSmallScreen) {
    return (
      <DropdownMenuItem className="gap-2" onSelect={onOpenSheet}>
        <Palette aria-hidden="true" className="size-4" />
        Appearance
      </DropdownMenuItem>
    );
  }

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="gap-2">
        <Palette aria-hidden="true" className="size-4" />
        Appearance
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-56">
        <ThemeRadioItems />
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function ThemeSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent aria-describedby={undefined}>
        <DrawerHeader>
          <DrawerTitle>Appearance</DrawerTitle>
        </DrawerHeader>
        <div className="px-4 pb-6">
          <ThemePicker />
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export function ThemeMenu({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <ThemeRadioItems />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const ThemeButton = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<"button">
>(({ className, ...props }, ref) => {
  const { resolvedTheme } = useTheme();
  const Icon = resolvedTheme === "dark" ? Moon : Sun;

  return (
    <button
      ref={ref}
      type="button"
      aria-label="Change appearance"
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        className,
      )}
      {...props}
    >
      <Icon aria-hidden="true" className="size-4" />
    </button>
  );
});
ThemeButton.displayName = "ThemeButton";

const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function ThemePicker() {
  const { mode, preset, setTheme } = useTheme();
  const modeLabelId = useId();
  const presetLabelId = useId();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span id={modeLabelId} className="text-sm font-medium">
          Mode
        </span>
        <div
          role="group"
          aria-labelledby={modeLabelId}
          className="grid grid-cols-3 gap-1 rounded-lg bg-foreground/[0.07] p-1"
        >
          {MODES.map((option) => {
            const { icon: Icon, label } = MODE_OPTIONS[option];
            const selected = mode === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                onClick={() => setTheme({ mode: option })}
                className={cn(
                  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                  FOCUS_RING,
                  selected &&
                    "bg-background text-foreground shadow-sm ring-1 ring-border",
                )}
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <span id={presetLabelId} className="text-sm font-medium">
          Theme
        </span>
        <div
          role="group"
          aria-labelledby={presetLabelId}
          className="grid grid-cols-3 sm:grid-cols-5 gap-2"
        >
          {PRESETS.map((option) => {
            const selected = preset === option;
            return (
              <button
                key={option}
                type="button"
                aria-pressed={selected}
                onClick={() => setTheme({ preset: option })}
                className={cn(
                  "flex flex-col items-center gap-1.5 rounded-lg text-xs text-muted-foreground transition-colors hover:text-foreground",
                  FOCUS_RING,
                  selected && "font-medium text-foreground",
                )}
              >
                <ThemeSwatch
                  preset={option}
                  className={cn(
                    "h-12 w-full gap-1.5 rounded-lg",
                    selected && "outline outline-2 outline-offset-2 outline-primary",
                  )}
                />
                {PRESET_LABELS[option]}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
