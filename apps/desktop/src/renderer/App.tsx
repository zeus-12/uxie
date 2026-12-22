import { useEffect, useState } from "react";
import { SETTINGS_HASH } from "../ipc-contract";
import { Library } from "./library";
import { Reader } from "./reader";
import { SettingsDialog } from "./settings";
import { UpdateBanner } from "./update-banner";

type View = { name: "library" } | { name: "reader"; id: string };

export default function App() {
  const [view, setView] = useState<View>({ name: "library" });
  const [settingsOpen, setSettingsOpen] = useState(
    () => window.location.hash === `#${SETTINGS_HASH}`,
  );

  useEffect(
    () => window.uxieAPI.onPdfOpened(() => setView({ name: "library" })),
    [],
  );
  useEffect(
    () => window.uxieAPI.onOpenSettings(() => setSettingsOpen(true)),
    [],
  );

  return (
    <>
      {view.name === "reader" ? (
        <Reader
          id={view.id}
          onBack={() => setView({ name: "library" })}
          onSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <Library
          onOpen={(id) => setView({ name: "reader", id })}
          onSettings={() => setSettingsOpen(true)}
        />
      )}
      <UpdateBanner />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
