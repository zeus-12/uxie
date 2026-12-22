import { app, Menu, shell } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { ZoomDirection } from "../ipc-contract";
import { checkForUpdateFromMenu, RELEASES_URL } from "./updates";

const isMac = process.platform === "darwin";

interface MenuActions {
  importPdfs: () => void;
  openSettings: () => void;
  zoom: (direction: ZoomDirection) => void;
}

export function buildMenu({
  importPdfs,
  openSettings,
  zoom,
}: MenuActions): Menu {
  const updates: MenuItemConstructorOptions = {
    id: "check-for-updates",
    label: "Check for Updates…",
    click: () => void checkForUpdateFromMenu(),
  };
  const settings: MenuItemConstructorOptions = {
    id: "settings",
    label: "Settings…",
    accelerator: "CommandOrControl+,",
    click: openSettings,
  };
  const separator: MenuItemConstructorOptions = { type: "separator" };

  const appMenu: MenuItemConstructorOptions = {
    label: app.name,
    submenu: [
      { role: "about" },
      updates,
      separator,
      settings,
      separator,
      { role: "services" },
      separator,
      { role: "hide" },
      { role: "hideOthers" },
      { role: "unhide" },
      separator,
      { role: "quit" },
    ],
  };

  const developerItems: MenuItemConstructorOptions[] = app.isPackaged
    ? []
    : [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        separator,
      ];

  return Menu.buildFromTemplate([
    ...(isMac ? [appMenu] : []),
    {
      label: "File",
      submenu: [
        {
          id: "import-pdf",
          label: "Import PDF…",
          accelerator: "CommandOrControl+O",
          click: importPdfs,
        },
        {
          role: "recentDocuments",
          submenu: [{ role: "clearRecentDocuments" }],
        },
        separator,
        ...(isMac ? [] : [settings, updates, separator]),
        { role: isMac ? "close" : "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        ...developerItems,
        {
          id: "zoom-reset",
          label: "Actual Size",
          accelerator: "CommandOrControl+0",
          click: () => zoom("reset"),
        },
        {
          id: "zoom-in",
          label: "Zoom In",
          accelerator: "CommandOrControl+=",
          click: () => zoom("in"),
        },
        {
          label: "Zoom In",
          accelerator: "CommandOrControl+Plus",
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: () => zoom("in"),
        },
        {
          id: "zoom-out",
          label: "Zoom Out",
          accelerator: "CommandOrControl+-",
          click: () => zoom("out"),
        },
        separator,
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        {
          label: "What's New",
          click: () => void shell.openExternal(RELEASES_URL),
        },
        {
          label: "Send Feedback",
          click: () =>
            void shell.openExternal("https://uxie.vercel.app/feedback"),
        },
      ],
    },
  ]);
}
