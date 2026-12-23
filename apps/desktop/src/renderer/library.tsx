import { useCallback, useEffect, useState } from "react";
import { PlusIcon, SearchIcon, SettingsIcon } from "lucide-react";
import { Input } from "@uxie/shared/components/ui/input";
import { Skeleton } from "@uxie/shared/components/ui/skeleton";
import { AddDocCard } from "@uxie/shared/components/workspace/add-doc-card";
import { DocCard } from "@uxie/shared/components/workspace/doc-card";
import type { Document } from "@uxie/shared/schema";
import { ToolbarButton } from "./components/toolbar-button";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-6 gap-y-7";

export function Library({
  revision,
  onAdd,
  onOpen,
  onSettings,
}: {
  revision: number;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onSettings: () => void;
}) {
  const [docs, setDocs] = useState<Document[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const refresh = useCallback(() => {
    window.uxieAPI
      .listDocuments()
      .then((d) => {
        setDocs(d);
        setError(null);
      })
      .catch((e) => setError(message(e)));
  }, []);

  useEffect(refresh, [refresh, revision]);

  async function confirmDelete(doc: Document) {
    try {
      if (await window.uxieAPI.deleteDocument(doc.id, doc.title)) refresh();
    } catch (e) {
      setError(message(e));
    }
  }

  async function showDocumentMenu(doc: Document) {
    const chosen = await window.uxieAPI.popupMenu([
      { id: "open", label: "Open" },
      "separator",
      { id: "delete", label: "Delete…" },
    ]);
    if (chosen === "open") onOpen(doc.id);
    else if (chosen === "delete") await confirmDelete(doc);
  }

  const query = search.trim().toLowerCase();
  const matches = docs?.filter((doc) =>
    doc.title.trim().toLowerCase().includes(query),
  );

  return (
    <div className="flex h-full flex-col">
      <header className="window-toolbar app-drag">
        <h1 className="text-[15px] font-semibold">Your library</h1>
        <div className="ml-auto flex items-center gap-1">
          <label className="app-no-drag relative mr-1">
            <SearchIcon
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              className="h-8 w-56 rounded-full pl-8"
              type="search"
              aria-label="Search your library"
              placeholder="Search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <ToolbarButton label="Import PDF" onClick={onAdd}>
            <PlusIcon className="size-[18px]" />
          </ToolbarButton>
          <ToolbarButton label="Settings" onClick={onSettings}>
            <SettingsIcon className="size-[18px]" />
          </ToolbarButton>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-3">
        {error && (
          <div className="mb-4 flex items-center justify-between rounded-lg bg-danger-subtle px-4 py-2 text-sm text-danger">
            <span>{error}</span>
            <button onClick={refresh} className="font-medium">
              Retry
            </button>
          </div>
        )}
        {docs === null && !error && (
          <div className={GRID}>
            {Array.from({ length: 8 }, (_, i) => (
              <Skeleton key={i} className="aspect-[3/4] w-full" />
            ))}
          </div>
        )}
        {matches && (
          <div className={GRID}>
            {!query && <AddDocCard onClick={onAdd} />}
            {matches.map((doc) => (
              <DocCard
                key={doc.id}
                title={doc.title}
                isCollab={false}
                isVectorised={doc.isVectorised}
                coverImageUrl={doc.coverImageUrl}
                pageCount={doc.pageCount}
                lastReadPage={doc.lastReadPage}
                onOpen={() => onOpen(doc.id)}
                onContextMenu={() => void showDocumentMenu(doc)}
              />
            ))}
          </div>
        )}
        {query && matches?.length === 0 && (
          <p className="pt-24 text-center text-sm text-muted-foreground">
            No results for “{search.trim()}”
          </p>
        )}
      </main>
    </div>
  );
}
