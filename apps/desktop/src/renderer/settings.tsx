import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import { Button } from "@uxie/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@uxie/shared/components/ui/dialog";
import { Label } from "@uxie/shared/components/ui/label";
import { Spinner } from "@uxie/shared/components/ui/spinner";
import { ThemePicker } from "@uxie/shared/components/theme/theme-controls";
import type { Settings } from "../ipc-contract";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function SettingsGroup({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="px-1 text-sm font-semibold">
        {title}
      </h3>
      <div className="divide-y divide-foreground/10 rounded-xl bg-foreground/5">
        {children}
      </div>
      {description && (
        <p className="px-1 text-xs text-muted-foreground">{description}</p>
      )}
    </section>
  );
}

function SettingsField({
  id,
  label,
  onChange,
  ...input
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  type?: "text" | "password";
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex h-11 items-center gap-4 px-3">
      <Label htmlFor={id} className="shrink-0 font-normal">
        {label}
      </Label>
      <input
        id={id}
        className="h-full min-w-0 flex-1 bg-transparent text-right text-sm outline-none placeholder:text-muted-foreground"
        onChange={(e) => onChange(e.target.value)}
        {...input}
      />
    </div>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatus("idle");
    window.uxieAPI
      .getSettings()
      .then(setSettings)
      .catch((e) => setError(message(e)));
  }, [open]);

  function patchLlm(patch: Partial<Settings["llm"]>) {
    setStatus("idle");
    setSettings((s) => (s ? { ...s, llm: { ...s.llm, ...patch } } : s));
  }

  async function save() {
    if (!settings || status === "saving") return;
    setStatus("saving");
    try {
      await window.uxieAPI.setSettings(settings);
      setError(null);
      setStatus("saved");
      if (savedTimer.current) clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setStatus("idle"), 2000);
    } catch (e) {
      setError(message(e));
      setStatus("idle");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(85vh,760px)] max-w-[520px] grid-rows-[auto_minmax(0,1fr)] gap-0 p-0">
        <DialogHeader className="px-5 pb-3 pt-5">
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription className="sr-only">
            Appearance and language model settings
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-5 pt-1">
          <SettingsGroup title="Appearance">
            <div className="p-3">
              <ThemePicker />
            </div>
          </SettingsGroup>

          <SettingsGroup
            title="AI"
            description="Works with any OpenAI-compatible endpoint."
          >
            {settings === null ? (
              <div className="flex justify-center py-6">
                <Spinner />
              </div>
            ) : (
              <>
                <SettingsField
                  id="baseUrl"
                  label="Base URL"
                  value={settings.llm.baseUrl}
                  placeholder="http://localhost:11434/v1"
                  onChange={(baseUrl) => patchLlm({ baseUrl })}
                />
                <SettingsField
                  id="model"
                  label="Model"
                  value={settings.llm.model}
                  placeholder="llama3.1"
                  onChange={(model) => patchLlm({ model })}
                />
                <SettingsField
                  id="apiKey"
                  label="API key"
                  type="password"
                  value={settings.llm.apiKey}
                  placeholder="Optional"
                  onChange={(apiKey) => patchLlm({ apiKey })}
                />
              </>
            )}
          </SettingsGroup>

          <div className="flex items-center justify-end gap-3">
            {error && (
              <p className="mr-auto text-sm text-destructive">{error}</p>
            )}
            <Button
              onClick={save}
              disabled={settings === null || status === "saving"}
              className="min-w-20"
            >
              {status === "saving" ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : status === "saved" ? (
                <>
                  <CheckIcon className="mr-1.5 size-4" /> Saved
                </>
              ) : (
                "Save"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
