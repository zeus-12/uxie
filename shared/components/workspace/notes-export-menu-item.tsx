import { Download } from "lucide-react";
import {
  notesToMarkdown,
  type ResolveNoteFileUrl,
} from "../../lib/notes-export";
import { useBlocknoteEditorStore } from "../../lib/store";
import { DropdownMenuItem } from "../ui/dropdown-menu";
import { toast } from "../ui/sonner";

interface NotesExportOptions {
  onExport: (markdown: string) => Promise<void>;
  resolveFileUrl?: ResolveNoteFileUrl;
}

export function useNotesExport({
  onExport,
  resolveFileUrl,
}: NotesExportOptions) {
  const editor = useBlocknoteEditorStore((s) => s.editor);

  const exportNotes = async () => {
    if (!editor) return;
    try {
      await onExport(await notesToMarkdown(editor, resolveFileUrl));
    } catch (error) {
      toast.error("Couldn't export notes", {
        description: error instanceof Error ? error.message : String(error),
      });
    }
  };

  return { ready: editor !== null, exportNotes };
}

export function NotesExportMenuItem(options: NotesExportOptions) {
  const { ready, exportNotes } = useNotesExport(options);

  return (
    <DropdownMenuItem
      className="cursor-pointer gap-2"
      disabled={!ready}
      onSelect={() => void exportNotes()}
    >
      <Download size={16} />
      Export notes
    </DropdownMenuItem>
  );
}
