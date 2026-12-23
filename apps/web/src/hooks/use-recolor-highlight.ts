import { api } from "@/lib/api";
import type { HighlightColor } from "@uxie/shared/lib/highlight-colors";
import { toast } from "sonner";

export function useRecolorHighlight(docId: string) {
  const utils = api.useContext();
  const setColor = (id: string, color: HighlightColor, onlyIf?: HighlightColor) =>
    utils.document.getDocData.setData({ docId }, (old) => {
      if (!old) return old;
      const recolor = <T extends { id: string; color: HighlightColor }>(h: T): T =>
        h.id === id && (!onlyIf || h.color === onlyIf) ? { ...h, color } : h;
      if (old.kind === "pdf") return { ...old, highlights: old.highlights.map(recolor) };
      return { ...old, highlights: old.highlights.map(recolor) };
    });
  const { mutate } = api.highlight.updateColor.useMutation({
    async onMutate({ id, color }) {
      await utils.document.getDocData.cancel({ docId });
      const before = utils.document.getDocData
        .getData({ docId })
        ?.highlights.find((h) => h.id === id)?.color;
      setColor(id, color);
      return { before };
    },
    onError(_error, { id, color }, context) {
      toast.error("Couldn't change the highlight colour", { duration: 3000 });
      if (context?.before) setColor(id, context.before, color);
    },
    onSettled() {
      void utils.document.getDocData.invalidate({ docId });
    },
  });

  return (id: string, color: HighlightColor) => mutate({ documentId: docId, id, color });
}
