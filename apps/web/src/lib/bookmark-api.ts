import { api } from "@/lib/api";
import type { BookmarkApi } from "@uxie/shared/hooks/use-bookmarks";
import { useMemo } from "react";

export function useServerBookmarkApi(): BookmarkApi {
  const { client } = api.useContext();
  return useMemo(
    () => ({
      list: (documentId) => client.bookmark.list.query({ documentId }),
      create: (input) => client.bookmark.create.mutate(input),
      rename: (id, label) => client.bookmark.rename.mutate({ id, label }),
      remove: (id) => client.bookmark.delete.mutate({ id }),
    }),
    [client],
  );
}
