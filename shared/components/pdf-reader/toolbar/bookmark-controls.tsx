import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Bookmark as BookmarkIcon,
  BookmarkCheck,
  BookmarkPlus,
  Crosshair,
  File,
  MapPin,
  MapPinPlus,
  Pencil,
  TextQuote,
  Trash2,
} from "lucide-react";
import type { Bookmark } from "../../../schema";
import {
  bookmarkKind,
  bookmarkRowDefaultTitle,
  bookmarkRowTitle,
  bookmarkTitle,
  isPageBookmarked,
  isQuietBookmarkTitle,
} from "../../../lib/bookmarks";
import { cn } from "../../../lib/utils";
import { useBookmarkLinkStore } from "../../../lib/store";
import { ToolbarPopover } from "./toolbar-popover";

export interface BookmarkControlsProps {
  bookmarks: Bookmark[];
  pageNumber: number;
  loading: boolean;
  savingPage: boolean;
  droppingPin: boolean;
  pinDropUnavailable: boolean;
  onTogglePinDrop: () => void;
  onAddPage: (pageNumber: number) => Promise<void>;
  onOpenBookmark: (bookmark: Bookmark) => void;
  onRenameBookmark: (bookmark: Bookmark, label: string | null) => Promise<void>;
  onDeleteBookmark: (bookmark: Bookmark) => Promise<void>;
}

const KIND_ICON = { page: File, passage: TextQuote, pin: MapPin } as const;

const ROW_SELECTOR = "[data-bookmark-row]";
const NAVIGATION_KEYS = ["ArrowDown", "ArrowUp", "Home", "End"];

function moveRowFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (!NAVIGATION_KEYS.includes(event.key)) return;
  if (event.target instanceof HTMLInputElement) return;
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(ROW_SELECTOR),
  );
  if (!rows.length) return;
  event.preventDefault();
  const current = rows.findIndex(
    (row) => row.parentElement?.contains(document.activeElement),
  );
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
      ? rows.length - 1
      : event.key === "ArrowDown"
      ? Math.min(rows.length - 1, current + 1)
      : Math.max(0, current - 1);
  rows[next]?.focus();
}

function triggerLabel(
  loading: boolean,
  count: number,
  pageSaved: boolean,
): string {
  if (loading) return "Bookmarks";
  return `Bookmarks, ${count} saved${pageSaved ? ", current page saved" : ""}`;
}

export function BookmarkControls({
  open,
  onOpenChange,
  bookmarks,
  pageNumber,
  loading,
  savingPage,
  droppingPin,
  pinDropUnavailable,
  onTogglePinDrop,
  onAddPage,
  onOpenBookmark,
  onRenameBookmark,
  onDeleteBookmark,
}: BookmarkControlsProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const pageSaved = isPageBookmarked(bookmarks, pageNumber);
  const { revealedId, clearReveal, hover } = useBookmarkLinkStore();

  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });

  useEffect(() => {
    if (revealedId) onOpenChangeRef.current(true);
  }, [revealedId]);

  useEffect(() => {
    if (!open) clearReveal();
  }, [open, clearReveal]);

  return (
    <ToolbarPopover
      open={open}
      onOpenChange={onOpenChange}
      label="Bookmarks"
      triggerLabel={triggerLabel(loading, bookmarks.length, pageSaved)}
      alignOffset={8}
      className="w-80"
      triggerClassName={cn(
        "flex gap-1.5 tabular-nums motion-safe:active:scale-[0.96]",
        droppingPin && "bg-muted text-foreground",
      )}
      trigger={
        <>
          <BookmarkIcon
            aria-hidden="true"
            className="h-5 w-5"
            fill={pageSaved ? "currentColor" : "none"}
          />
          {!loading && (
            <span className="min-w-[1ch] text-sm font-medium">
              {bookmarks.length}
            </span>
          )}
        </>
      }
    >
      <div className="flex gap-0.5 p-1">
        <ActionButton
          disabled={loading || savingPage || pageNumber < 1 || pageSaved}
          onClick={() => void onAddPage(pageNumber)}
          icon={pageSaved ? BookmarkCheck : BookmarkPlus}
        >
          {pageSaved ? `Page ${pageNumber} saved` : `Save page ${pageNumber}`}
        </ActionButton>
        <ActionButton
          disabled={loading || pinDropUnavailable}
          title={
            pinDropUnavailable
              ? "Zoom out of reflowed text to drop a pin"
              : undefined
          }
          aria-pressed={droppingPin}
          onClick={() => {
            onOpenChange(false);
            onTogglePinDrop();
          }}
          icon={MapPinPlus}
        >
          {droppingPin ? "Click the page" : "Drop pin"}
        </ActionButton>
      </div>
      <div className="border-t border-border">
        {loading ? (
          <div className="p-1" role="status" aria-label="Loading bookmarks">
            <div className="h-8 animate-pulse rounded-md bg-muted" />
          </div>
        ) : bookmarks.length === 0 ? (
          <p className="px-4 py-[22px] text-center text-[13px] font-medium">
            No bookmarks yet
          </p>
        ) : (
          <div
            role="list"
            aria-label="Bookmarks"
            className="max-h-80 overflow-y-auto overscroll-contain p-1"
            onKeyDown={moveRowFocus}
          >
            {bookmarks.map((bookmark) => (
              <BookmarkRow
                key={bookmark.id}
                bookmark={bookmark}
                selected={bookmark.id === revealedId}
                onHover={(hovering) => hover(hovering ? bookmark.id : null)}
                onOpen={() => {
                  onOpenChange(false);
                  onOpenBookmark(bookmark);
                }}
                onRename={(label) => onRenameBookmark(bookmark, label)}
                onDelete={() => void onDeleteBookmark(bookmark)}
              />
            ))}
          </div>
        )}
      </div>
    </ToolbarPopover>
  );
}

function ActionButton({
  icon: Icon,
  children,
  ...props
}: {
  icon: typeof BookmarkIcon;
  children: ReactNode;
  disabled: boolean;
  onClick: () => void;
  title?: string;
  "aria-pressed"?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      className="flex h-8 min-w-0 flex-1 items-center gap-2.5 whitespace-nowrap rounded-md px-2 text-[13px] font-medium outline-none transition-colors duration-100 hover:bg-accent focus-visible:bg-accent disabled:opacity-50 disabled:hover:bg-transparent aria-pressed:bg-primary/10 aria-pressed:text-primary motion-safe:active:scale-[0.96]"
    >
      <Icon aria-hidden="true" className="size-[15px] shrink-0" />
      <span className="truncate">{children}</span>
    </button>
  );
}

export function PinDropHint({ onCancel }: { onCancel: () => void }) {
  return (
    <div
      data-surface="floating"
      role="status"
      className="absolute bottom-[calc(100%+0.75rem)] left-1/2 z-[99] flex h-9 -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-[10px] border border-border bg-popover pl-3 pr-1.5 text-[13px] font-medium text-popover-foreground shadow-lg"
    >
      <Crosshair aria-hidden="true" className="size-[15px] shrink-0" />
      <span>Click the page to drop a pin</span>
      <button
        type="button"
        onClick={onCancel}
        className="flex h-[26px] items-center gap-1.5 rounded-md px-1.5 text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:text-foreground"
      >
        Cancel
        <kbd className="rounded border border-border bg-muted/50 px-1 py-0.5 font-sans text-[11px] font-medium leading-none text-muted-foreground">
          Esc
        </kbd>
      </button>
    </div>
  );
}

function revealInList(row: HTMLElement) {
  const list = row.closest<HTMLElement>("[role=list]");
  if (!list) return;
  const rowBox = row.getBoundingClientRect();
  const listBox = list.getBoundingClientRect();
  if (rowBox.top < listBox.top) list.scrollTop -= listBox.top - rowBox.top;
  else if (rowBox.bottom > listBox.bottom)
    list.scrollTop += rowBox.bottom - listBox.bottom;
}

function BookmarkRow({
  bookmark,
  selected,
  onHover,
  onOpen,
  onRename,
  onDelete,
}: {
  bookmark: Bookmark;
  selected: boolean;
  onHover: (hovering: boolean) => void;
  onOpen: () => void;
  onRename: (label: string | null) => Promise<void>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLButtonElement>(null);
  const Icon = KIND_ICON[bookmarkKind(bookmark)];
  const title = bookmarkTitle(bookmark);
  const rowTitle = bookmarkRowTitle(bookmark);

  useEffect(() => {
    const row = rowRef.current;
    if (!selected || !row) return;
    revealInList(row);
    row.focus({ preventScroll: true });
  }, [selected]);

  useEffect(() => {
    if (!editing) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [editing]);

  const startEditing = () => {
    setDraft(bookmark.label ?? "");
    setEditing(true);
  };

  const stopEditing = () => {
    setEditing(false);
    requestAnimationFrame(() => rowRef.current?.focus());
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await onRename(draft.trim() || null);
      stopEditing();
    } catch {
      inputRef.current?.focus();
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <form
        role="listitem"
        className="flex h-8 items-center gap-2.5 rounded-md bg-muted px-2 text-[13px] ring-1 ring-inset ring-ring/40"
        onSubmit={(event) => void submit(event)}
      >
        <Icon
          aria-hidden="true"
          className="size-[15px] shrink-0 text-muted-foreground"
        />
        <input
          ref={inputRef}
          aria-label="Bookmark name"
          value={draft}
          maxLength={80}
          disabled={saving}
          placeholder={bookmarkRowDefaultTitle(bookmark)}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => {
            if (!saving) setEditing(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            stopEditing();
          }}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
        />
      </form>
    );
  }

  return (
    <div
      role="listitem"
      data-selected={selected || undefined}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      className="group relative flex items-center rounded-md transition-colors duration-100 hover:bg-muted has-[:focus-visible]:bg-muted data-[selected]:bg-[hsl(var(--palette-blue)/0.12)]"
    >
      <button
        ref={rowRef}
        type="button"
        data-bookmark-row
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key !== "F2") return;
          event.preventDefault();
          startEditing();
        }}
        aria-label={`${rowTitle}, page ${bookmark.pageNumber}`}
        className="flex h-8 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 text-left text-[13px] outline-none"
      >
        <Icon
          aria-hidden="true"
          className="size-[15px] shrink-0 text-muted-foreground"
        />
        <span
          className={cn(
            "min-w-0 flex-1 truncate",
            isQuietBookmarkTitle(bookmark) && "text-muted-foreground",
          )}
        >
          {rowTitle}
        </span>
        <span className="w-[3.25rem] shrink-0 text-right text-xs tabular-nums text-muted-foreground transition-opacity duration-100 group-hover:opacity-0 group-has-[:focus-visible]:opacity-0 group-data-[selected]:opacity-0">
          {bookmark.pageNumber}
        </span>
      </button>
      <div className="absolute right-1 flex opacity-0 transition-opacity duration-100 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 group-data-[selected]:opacity-100">
        <button
          type="button"
          onClick={startEditing}
          aria-label={`Rename ${title}`}
          title="Rename"
          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:bg-background focus-visible:text-foreground focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${title}`}
          title="Delete"
          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground outline-none hover:bg-background hover:text-destructive focus-visible:bg-background focus-visible:text-destructive focus-visible:ring-1 focus-visible:ring-ring"
        >
          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
