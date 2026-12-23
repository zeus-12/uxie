import { lazy, Suspense, useEffect, useState } from "react";
import { toast } from "@uxie/shared/components/ui/sonner";
import { Library } from "./library";
import { SettingsDialog } from "./settings";
import { UpdateBanner } from "./update-banner";
import { usePdfImport } from "./use-pdf-import";

const Reader = lazy(() =>
  import("./reader").then((module) => ({ default: module.Reader })),
);

type View = { name: "library" } | { name: "reader"; id: string };

export default function App() {
  const [view, setView] = useState<View>({ name: "library" });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [libraryRevision, setLibraryRevision] = useState(0);
  const refreshLibrary = () => setLibraryRevision((revision) => revision + 1);

  const pdfImport = usePdfImport({
    onImported: (doc) => {
      refreshLibrary();
      if (view.name === "reader") {
        toast.success(`Added "${doc.title}" to your library`);
      }
    },
    onCoverSaved: refreshLibrary,
  });

  useEffect(() => {
    const openIfRequested = async () => {
      if (await window.uxieAPI.takeSettingsRequest()) setSettingsOpen(true);
    };
    void openIfRequested();
    return window.uxieAPI.onOpenSettings(() => void openIfRequested());
  }, []);

  return (
    <>
      {view.name === "reader" ? (
        <Suspense>
          <Reader
            id={view.id}
            onBack={() => setView({ name: "library" })}
            onSettings={() => setSettingsOpen(true)}
          />
        </Suspense>
      ) : (
        <Library
          revision={libraryRevision}
          onAdd={pdfImport.start}
          onOpen={(id) => setView({ name: "reader", id })}
          onSettings={() => setSettingsOpen(true)}
        />
      )}
      {pdfImport.dialog}
      <UpdateBanner />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
