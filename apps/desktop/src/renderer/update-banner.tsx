import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@uxie/shared/components/ui/button";
import type { UpdateCheck } from "../ipc-contract";

const DISMISSED_KEY = "uxie-dismissed-update";

type Update = Extract<UpdateCheck, { status: "available" }>;

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);

  useEffect(() => {
    void window.uxieAPI.checkForUpdate().then((result) => {
      if (result.status !== "available") return;
      if (localStorage.getItem(DISMISSED_KEY) === result.version) return;
      setUpdate(result);
    });
  }, []);

  if (!update) return null;

  function dismiss(version: string) {
    localStorage.setItem(DISMISSED_KEY, version);
    setUpdate(null);
  }

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-40 flex items-center gap-3 rounded-lg border border-border bg-popover py-2 pl-4 pr-2 text-sm text-popover-foreground shadow-lg"
    >
      <span>Uxie {update.version} is available</span>
      <Button asChild size="sm">
        <a href={update.url} target="_blank" rel="noreferrer">
          Download
        </a>
      </Button>
      <button
        onClick={() => dismiss(update.version)}
        aria-label="Dismiss"
        className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
      >
        <XIcon className="size-4" />
      </button>
    </div>
  );
}
