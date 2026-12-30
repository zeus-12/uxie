import { BaseSttProvider } from "@/lib/stt/base-stt-provider";
import { MoonshineProvider } from "@/lib/stt/providers/moonshine-provider";
import type { STTEngineType } from "@/lib/stt/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

interface UseLocalSttOptions {
  /** Called once per finalized speech segment with its transcript. */
  onTranscript?: (text: string) => void;
}

// Persist provider instances across remounts so the (expensive) model isn't
// reloaded — mirrors the local-TTS singleton pattern.
const providers = new Map<STTEngineType, BaseSttProvider>();

function getProvider(engine: STTEngineType): BaseSttProvider {
  let instance = providers.get(engine);
  if (!instance) {
    instance = new MoonshineProvider();
    providers.set(engine, instance);
  }
  return instance;
}

export function useLocalStt(
  engine: STTEngineType,
  options: UseLocalSttOptions = {},
) {
  // `isListening` reflects the real, mic-is-live state (driven by the provider
  // once the VAD is actually running). `isStarting` covers the async gap
  // between pressing start and listening beginning (mic + model load) — so the
  // UI never claims "paused" while it's actually spinning up.
  const [isListening, setIsListening] = useState(false);
  const [isStarting, setIsStarting] = useState(false);

  const onTranscriptRef = useRef(options.onTranscript);
  onTranscriptRef.current = options.onTranscript;

  // A single toast tracks the whole startup lifecycle (mic → model → listening).
  const toastIdRef = useRef<string | number | null>(null);

  const clearToast = useCallback(() => {
    if (toastIdRef.current !== null) {
      toast.dismiss(toastIdRef.current);
      toastIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    const provider = getProvider(engine);

    provider.onTranscript = (text) => onTranscriptRef.current?.(text);

    provider.onStateChange = (listening) => {
      setIsListening(listening);
      setIsStarting(false);
      if (listening && toastIdRef.current !== null) {
        toast.success("Listening — read aloud!", { id: toastIdRef.current });
        toastIdRef.current = null;
      }
    };

    provider.onError = (error) => {
      setIsListening(false);
      setIsStarting(false);
      if (toastIdRef.current !== null) {
        toast.error(error.message, { id: toastIdRef.current });
        toastIdRef.current = null;
      } else {
        toast.error(error.message);
      }
    };

    provider.onLoadProgress = (progress) => {
      if (toastIdRef.current === null) return;
      if (progress.status === "downloading") {
        toast.loading("Downloading speech model… (first use only)", {
          id: toastIdRef.current,
        });
      } else if (progress.status === "loading") {
        toast.loading("Loading speech model…", { id: toastIdRef.current });
      }
    };

    return () => {
      // Release the mic when the engine changes or the component unmounts.
      provider.stop();
      provider.onTranscript = undefined;
      provider.onStateChange = undefined;
      provider.onError = undefined;
      provider.onLoadProgress = undefined;
      clearToast();
      setIsStarting(false);
    };
  }, [engine, clearToast]);

  const start = useCallback(async () => {
    setIsStarting(true);
    toastIdRef.current = toast.loading("Starting Speak Along…");
    await getProvider(engine).start();
  }, [engine]);

  const stop = useCallback(() => {
    getProvider(engine).stop();
    setIsStarting(false);
    clearToast();
  }, [engine, clearToast]);

  return { start, stop, isListening, isStarting };
}
