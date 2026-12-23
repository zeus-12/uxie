import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_THEME,
  parseTheme,
  PRESET_TOKENS,
  serializeTheme,
  THEME_STORAGE_KEY,
  type ResolvedTheme,
  type Theme,
} from "../../lib/theme";

interface ThemeContextValue extends Theme {
  resolvedTheme: ResolvedTheme;
  storedThemeApplied: boolean;
  setTheme: (change: Partial<Theme>) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const DARK_QUERY = "(prefers-color-scheme: dark)";

const useBrowserLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function applyTheme({ mode, preset }: Theme): ResolvedTheme {
  const systemTheme = window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
  const resolved = mode === "system" ? systemTheme : mode;
  const root = document.documentElement;
  root.dataset.theme = PRESET_TOKENS[preset][resolved];
  root.classList.toggle("dark", resolved === "dark");
  return resolved;
}

// Without this every `transition-colors` element animates separately and the
// switch smears across the screen instead of landing in one frame.
function withoutTransitions(change: () => void) {
  const style = document.createElement("style");
  style.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(style);
  change();
  void getComputedStyle(document.body).transition;
  requestAnimationFrame(() => style.remove());
}

function readStoredTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

function storeTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, serializeTheme(theme));
  } catch {
    return;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(DEFAULT_THEME);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");
  const [storedThemeApplied, setStoredThemeApplied] = useState(false);
  const themeRef = useRef<Theme>(DEFAULT_THEME);

  const show = useCallback((next: Theme) => {
    themeRef.current = next;
    setThemeState(next);
    withoutTransitions(() => setResolvedTheme(applyTheme(next)));
  }, []);

  useBrowserLayoutEffect(() => {
    show(readStoredTheme());
    setStoredThemeApplied(true);

    const media = window.matchMedia(DARK_QUERY);
    const handleSystemChange = () => {
      if (themeRef.current.mode === "system") show(themeRef.current);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) show(parseTheme(event.newValue));
    };
    media.addEventListener("change", handleSystemChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      media.removeEventListener("change", handleSystemChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [show]);

  const setTheme = useCallback(
    (change: Partial<Theme>) => {
      const next = { ...themeRef.current, ...change };
      storeTheme(next);
      show(next);
    },
    [show],
  );

  const value = useMemo(
    () => ({ ...theme, resolvedTheme, storedThemeApplied, setTheme }),
    [resolvedTheme, setTheme, storedThemeApplied, theme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return value;
}
