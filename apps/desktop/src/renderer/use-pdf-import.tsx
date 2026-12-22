import { useEffect, useRef, useState } from "react";
import {
  ImportPdfDialog,
  type ImportPhase,
  type PdfPreview,
} from "@uxie/shared/components/workspace/import-pdf-dialog";
import { ocrPdf, type OcrProgress } from "@uxie/shared/lib/ocr";
import type { Document } from "@uxie/shared/schema";
import type { PickedPdf } from "../ipc-contract";
import { toast } from "@uxie/shared/components/ui/sonner";
import { generateCover, previewPdf } from "./pdf-cover";

interface Pending {
  picked: PickedPdf;
  preview: PdfPreview;
  cover: Uint8Array | null;
}

const basePreview = (picked: PickedPdf): PdfPreview => ({
  name: picked.name,
  sizeBytes: picked.bytes.byteLength,
  pageCount: null,
  coverUrl: null,
});

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function applyOcr(
  { name, bytes }: PickedPdf,
  onProgress: (progress: OcrProgress) => void,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const file = new File([bytes], name, { type: "application/pdf" });
  const result = await ocrPdf(file, onProgress, signal);
  return result === file ? bytes : new Uint8Array(await result.arrayBuffer());
}

async function saveCover(id: string, preview: Uint8Array | null) {
  const png = preview ?? (await generateCover(id));
  if (png) await window.uxieAPI.setDocumentCover(id, png);
}

export function usePdfImport({
  onImported,
  onCoverSaved,
}: {
  onImported: (doc: Document) => void;
  onCoverSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [phase, setPhase] = useState<ImportPhase>({ kind: "review" });
  const [ocr, setOcr] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = useRef<PickedPdf | null>(null);
  const coverUrl = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const picking = useRef(false);
  const reviewing = useRef(false);
  const taking = useRef(false);
  const openedWhileTaking = useRef(false);

  function clear() {
    if (coverUrl.current) URL.revokeObjectURL(coverUrl.current);
    coverUrl.current = null;
    current.current = null;
    setPending(null);
    setError(null);
  }

  function close() {
    clear();
    abort.current = null;
    reviewing.current = false;
    setOpen(false);
    setPhase({ kind: "review" });
    void reviewOpenedPdf();
  }

  async function load(picked: PickedPdf) {
    clear();
    current.current = picked;
    setPending({ picked, preview: basePreview(picked), cover: null });

    try {
      const { pageCount, cover } = await previewPdf(picked.bytes);
      if (current.current !== picked) return;
      coverUrl.current = cover
        ? URL.createObjectURL(new Blob([cover], { type: "image/png" }))
        : null;
      setPending({
        picked,
        preview: {
          ...basePreview(picked),
          pageCount,
          coverUrl: coverUrl.current,
        },
        cover,
      });
    } catch (e) {
      if (current.current === picked) setError(message(e));
    }
  }

  async function pick(): Promise<PickedPdf | null> {
    if (picking.current) return null;
    picking.current = true;
    try {
      return await window.uxieAPI.pickPdf();
    } finally {
      picking.current = false;
    }
  }

  async function browse() {
    if (taking.current) return;
    try {
      const picked = await pick();
      if (picked) await (reviewing.current ? load(picked) : review(picked));
      else await reviewOpenedPdf();
    } catch (e) {
      setError(message(e));
    }
  }

  function removeFile() {
    clear();
    void reviewOpenedPdf();
  }

  async function start() {
    if (reviewing.current || taking.current) return;
    const picked = await pick().catch((e) => {
      toast.error(message(e));
      return null;
    });
    if (picked) await review(picked);
    else await reviewOpenedPdf();
  }

  async function review(picked: PickedPdf) {
    reviewing.current = true;
    setOcr(false);
    setPhase({ kind: "review" });
    setOpen(true);
    await load(picked);
  }

  async function takeOpenedPdf(): Promise<PickedPdf | null> {
    const opened = await window.uxieAPI.takeOpenedPdf();
    if (opened?.status !== "failed") return opened?.pdf ?? null;
    toast.error(`Couldn't open ${opened.name}`);
    return takeOpenedPdf();
  }

  async function reviewOpenedPdf() {
    if (picking.current) return;
    if (current.current) {
      toast.info("The other PDF will open after this one.");
      return;
    }
    if (taking.current) {
      openedWhileTaking.current = true;
      return;
    }
    taking.current = true;
    const picked = await takeOpenedPdf();
    taking.current = false;
    if (picked) {
      await review(picked);
    } else if (openedWhileTaking.current) {
      openedWhileTaking.current = false;
      await reviewOpenedPdf();
    }
  }

  const onPdfOpened = useRef(reviewOpenedPdf);
  onPdfOpened.current = reviewOpenedPdf;
  useEffect(() => {
    void onPdfOpened.current();
    return window.uxieAPI.onPdfOpened(() => void onPdfOpened.current());
  }, []);

  async function dropFile(file: File) {
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
      setError("Only PDF files can be imported.");
      return;
    }
    if (taking.current || picking.current) return;
    picking.current = true;
    const bytes = await file.arrayBuffer().finally(() => {
      picking.current = false;
    });
    const dropped = { name: file.name, bytes: new Uint8Array(bytes) };
    await (reviewing.current ? load(dropped) : review(dropped));
  }

  async function confirm() {
    if (!pending) return;
    const controller = new AbortController();
    abort.current = controller;
    setError(null);

    try {
      const bytes = ocr
        ? await applyOcr(
            pending.picked,
            (progress) => {
              if (!controller.signal.aborted) {
                setPhase({ kind: "ocr", progress });
              }
            },
            controller.signal,
          )
        : pending.picked.bytes;
      controller.signal.throwIfAborted();
      setPhase({ kind: "importing" });
      const doc = await window.uxieAPI.importDocument(
        pending.picked.name,
        bytes,
      );
      close();
      onImported(doc);
      saveCover(doc.id, pending.cover).then(onCoverSaved, (e: unknown) =>
        console.error("[cover] saving failed:", e),
      );
    } catch (e) {
      if (controller.signal.aborted) return;
      setError(message(e));
      setPhase({ kind: "review" });
    }
  }

  function cancel() {
    if (phase.kind === "importing") return;
    abort.current?.abort();
    close();
  }

  const dialog = (
    <ImportPdfDialog
      open={open}
      preview={pending?.preview ?? null}
      phase={phase}
      ocr={ocr}
      onOcrChange={setOcr}
      error={error}
      onBrowse={browse}
      onDropFile={(file) => void dropFile(file)}
      onClear={removeFile}
      onImport={confirm}
      onCancel={cancel}
    />
  );

  return { start, dialog };
}
