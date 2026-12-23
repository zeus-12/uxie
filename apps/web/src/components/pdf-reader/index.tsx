import PdfReader from "@/components/pdf-reader/reader";
import { ReaderHeader } from "@/components/workspace/reader-header";
import { addHighlightToNotes } from "@/lib/add-highlight-to-notes";
import { api } from "@/lib/api";
import { useServerBookmarkApi } from "@/lib/bookmark-api";
import { useRecolorHighlight } from "@/hooks/use-recolor-highlight";
import { useBlocknoteEditorStore } from "@/lib/store";
import { type AddHighlightType, HighlightContentType } from "@/types/highlight";
import type { PdfDocumentData } from "@/types/reader";
import { createId } from "@paralleldrive/cuid2";
import { HighlightTypeEnum } from "@prisma/client";
import { useRouter } from "next/router";
import { type PDFDocumentProxy } from "pdfjs-dist";

import { toast } from "sonner";
import { MAX_SAVED_HIGHLIGHT_TEXT } from "@uxie/shared/lib/highlights";

const DocViewer = ({
  canEdit,
  doc,
  onPdfDocumentChange,
}: {
  canEdit: boolean;
  doc: PdfDocumentData;
  onPdfDocumentChange?: (pdfDocument: PDFDocumentProxy | null) => void;
}) => {
  const { query, isReady } = useRouter();

  const docId = query?.docId as string;
  const utils = api.useContext();

  const { mutate: addHighlightMutation } = api.highlight.add.useMutation({
    async onMutate(newHighlight) {
      await utils.document.getDocData.cancel();
      const prevData = utils.document.getDocData.getData();

      utils.document.getDocData.setData({ docId: docId }, (old) => {
        if (!old || old.kind !== "pdf") return old;

        return {
          ...old,
          highlights: [
            ...old.highlights,
            {
              id: newHighlight.id,
              color: newHighlight.color,
              text: newHighlight.selectedText ?? null,
              position: {
                boundingRect: {
                  id: `${newHighlight.id}-bounds`,
                  ...newHighlight.boundingRect,
                  pageNumber: newHighlight.boundingRect.pageNumber ?? null,
                },
                rects: newHighlight.rects.map((rect, index) => ({
                  id: `${newHighlight.id}-rect-${index}`,
                  ...rect,
                  pageNumber: rect.pageNumber ?? null,
                })),
                pageNumber: newHighlight.pageNumber,
              },
            },
          ],
        };
      });

      return { prevData };
    },
    onError(err, newPost, ctx) {
      toast.error("Something went wrong", {
        duration: 3000,
      });

      utils.document.getDocData.setData({ docId: docId }, ctx?.prevData);
    },
    onSettled() {
      void utils.document.getDocData.invalidate();
    },
  });

  const { mutate: deleteHighlightMutation } = api.highlight.delete.useMutation({
    async onMutate(oldHighlight) {
      await utils.document.getDocData.cancel();
      const prevData = utils.document.getDocData.getData();

      utils.document.getDocData.setData({ docId: docId }, (old) => {
        if (!old || old.kind !== "pdf") return old;
        return {
          ...old,
          highlights: [
            ...old.highlights.filter(
              (highlight) => highlight.id !== oldHighlight.highlightId,
            ),
          ],
        };
      });

      return { prevData };
    },
    onError(err, newPost, ctx) {
      toast.error("Something went wrong", {
        duration: 3000,
      });
      utils.document.getDocData.setData({ docId: docId }, ctx?.prevData);
    },
    onSettled() {
      utils.document.getDocData.invalidate();
    },
  });

  const recolorHighlight = useRecolorHighlight(docId);
  const bookmarkApi = useServerBookmarkApi();

  async function addHighlight({ content, position, color }: AddHighlightType) {
    const highlightId = createId();

    if (!content.text && !content.image) return;
    const isTextHighlight = !content.image;

    addHighlightMutation({
      id: highlightId,
      boundingRect: position.boundingRect,
      type: isTextHighlight ? HighlightTypeEnum.TEXT : HighlightTypeEnum.IMAGE,
      documentId: docId,
      pageNumber: position.pageNumber,
      rects: position.rects,
      color,
      ...(isTextHighlight &&
      content.text &&
      content.text.length <= MAX_SAVED_HIGHLIGHT_TEXT
        ? { selectedText: content.text }
        : {}),
    });

    const editor = useBlocknoteEditorStore.getState().editor;

    if (isTextHighlight) {
      if (!content.text) return;

      void addHighlightToNotes({
        content: content.text,
        highlightId,
        type: HighlightContentType.TEXT,
        editor,
        canEdit,
        pageNumber: position.pageNumber,
      });
    } else {
      if (!content.image) return;

      void addHighlightToNotes({
        content: content.image,
        highlightId,
        type: HighlightContentType.IMAGE,
        editor,
        canEdit,
      });
    }
  }

  const deleteHighlight = (id: string) => {
    deleteHighlightMutation({
      documentId: docId,
      highlightId: id,
    });
  };

  if (!doc || !doc.highlights || !isReady) {
    return;
  }

  return (
    <div className="flex h-full flex-1 flex-col">
      <ReaderHeader title={doc.title} canEdit={canEdit} documentId={docId} />
      <div className="relative h-full w-full">
        <PdfReader
          deleteHighlight={canEdit ? deleteHighlight : undefined}
          recolorHighlight={canEdit ? recolorHighlight : undefined}
          doc={doc}
          addHighlight={canEdit ? addHighlight : undefined}
          onPdfDocumentChange={onPdfDocumentChange}
          bookmarkApi={bookmarkApi}
        />
      </div>
    </div>
  );
};

export default DocViewer;
