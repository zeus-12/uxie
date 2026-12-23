import { dialog, Menu } from "electron";
import type { BrowserWindow, MenuItemConstructorOptions } from "electron";
import type { PopupMenuItem } from "../ipc-contract";

export function popupMenu(
  win: BrowserWindow | null,
  items: PopupMenuItem[],
): Promise<string | null> {
  return new Promise((resolve) => {
    let chosen: string | null = null;
    const menu = Menu.buildFromTemplate(
      items.map((item) =>
        item === "separator"
          ? { type: "separator" }
          : {
              label: item.label,
              enabled: item.enabled ?? true,
              click: () => {
                chosen = item.id;
              },
            },
      ),
    );
    menu.popup({
      window: win ?? undefined,
      callback: () => resolve(chosen),
    });
  });
}

export async function confirmDelete(
  win: BrowserWindow | null,
  title: string,
): Promise<boolean> {
  const options = {
    type: "warning" as const,
    message: `Delete “${title}”?`,
    detail:
      "The PDF, its highlights, notes, chat and flashcards are deleted from Uxie. This can't be undone.",
    buttons: ["Delete", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  };
  const { response } = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  return response === 0;
}

export function attachTextContextMenu(win: BrowserWindow): void {
  const contents = win.webContents;
  contents.on("context-menu", (_event, params) => {
    const separator: MenuItemConstructorOptions = { type: "separator" };
    const hasSelection = params.selectionText.trim().length > 0;
    const items: MenuItemConstructorOptions[] = [];

    if (params.misspelledWord) {
      const { dictionarySuggestions, misspelledWord } = params;
      items.push(
        ...dictionarySuggestions.map((suggestion) => ({
          label: suggestion,
          click: () => contents.replaceMisspelling(suggestion),
        })),
        ...(dictionarySuggestions.length === 0
          ? [{ label: "No Guesses Found", enabled: false }]
          : []),
        separator,
        {
          label: "Learn Spelling",
          click: () =>
            contents.session.addWordToSpellCheckerDictionary(misspelledWord),
        },
        separator,
      );
    }
    if (hasSelection && process.platform === "darwin") {
      items.push(
        {
          label: "Look Up Selection",
          click: () => contents.showDefinitionForSelection(),
        },
        separator,
      );
    }
    if (params.isEditable) {
      items.push(
        { role: "cut", enabled: params.editFlags.canCut },
        { role: "copy", enabled: params.editFlags.canCopy },
        { role: "paste", enabled: params.editFlags.canPaste },
        { role: "selectAll", enabled: params.editFlags.canSelectAll },
      );
    } else if (hasSelection) {
      items.push({ role: "copy" });
    }

    if (items.length > 0) Menu.buildFromTemplate(items).popup({ window: win });
  });
}
