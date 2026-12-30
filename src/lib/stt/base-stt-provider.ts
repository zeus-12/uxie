import type { MicVAD } from "@ricky0123/vad-web";
import type {
  STTError,
  STTLoadProgress,
  STTProvider,
  STTProviderInfo,
} from "./types";

const SAMPLE_RATE = 16000;
// How often to re-transcribe the growing utterance while the user is speaking.
// Lower = more responsive word highlighting, but more compute. Self-throttles:
// if a transcription is still running, the interim tick is dropped.
const TRANSCRIBE_INTERVAL_MS = 300;
// Safety cap so a very long continuous read doesn't grow the buffer unbounded
// (and slow each transcription down). VAD normally resets at natural pauses.
const MAX_UTTERANCE_SAMPLES = SAMPLE_RATE * 20;

/**
 * Streaming on-device speech-to-text for real-time read-along.
 *
 * Uses Silero VAD (`@ricky0123/vad-web`) for mic capture + utterance
 * boundaries, but instead of only transcribing once the user pauses, it
 * re-transcribes the growing utterance every ~300ms so words are recognized
 * and highlighted *as they're spoken*. A final, padded pass runs at speech end
 * for accuracy. Subclasses only implement model loading + `transcribe()`.
 */
export abstract class BaseSttProvider implements STTProvider {
  abstract readonly info: STTProviderInfo;

  protected abstract loadModel(): Promise<void>;
  protected abstract transcribe(pcm: Float32Array): Promise<string>;
  abstract get isModelLoaded(): boolean;

  private vad: MicVAD | null = null;
  private modelLoadPromise: Promise<void> | null = null;
  private active = false;

  // Streaming accumulation state.
  private speaking = false;
  private utterance: Float32Array[] = [];
  private utteranceLength = 0;
  private lastTranscribeAt = 0;
  private pendingTranscription = false;
  private transcribeChain: Promise<void> = Promise.resolve();

  onTranscript?: (text: string) => void;
  onError?: (error: STTError) => void;
  onStateChange?: (listening: boolean) => void;
  onLoadProgress?: (progress: STTLoadProgress) => void;

  async init(): Promise<void> {
    if (this.isModelLoaded) return;
    if (!this.modelLoadPromise) {
      this.modelLoadPromise = this.loadModel().catch((err) => {
        this.modelLoadPromise = null;
        throw err;
      });
    }
    await this.modelLoadPromise;
  }

  async start(): Promise<void> {
    // Acquire the mic first (triggers the permission prompt) so we don't spend
    // time loading the model only to find the user denied access.
    if (!this.vad) {
      try {
        const { MicVAD } = await import("@ricky0123/vad-web");
        this.vad = await MicVAD.new({
          model: "v5",
          // Assets are self-hosted in /public/vad/ (copy-vad-assets.mjs);
          // vad-web's defaults 404 under Next.js.
          baseAssetPath: "/vad/",
          onnxWASMBasePath: "/vad/",
          ortConfig: (ort) => {
            // Single-threaded WASM: the threaded build needs cross-origin
            // isolation (COOP/COEP) we don't set, else the VAD hangs.
            ort.env.wasm.numThreads = 1;
          },
          // Tuned for reading aloud, not conversation.
          minSpeechMs: 140,
          redemptionMs: 600,
          preSpeechPadMs: 400,
          positiveSpeechThreshold: 0.35,
          negativeSpeechThreshold: 0.25,
          onSpeechStart: () => this.handleSpeechStart(),
          onFrameProcessed: (_probs, frame: Float32Array) =>
            this.handleFrame(frame),
          onSpeechEnd: (audio: Float32Array) => this.handleSpeechEnd(audio),
          onVADMisfire: () => this.resetUtterance(),
        });
      } catch (err) {
        this.onError?.(this.toSttError(err));
        return;
      }
    }

    try {
      await this.init();
    } catch (err) {
      console.error(`[STT ${this.info.id}] Model load failed:`, err);
      this.onError?.({
        type: "unknown",
        message: "Failed to load the speech recognition model.",
      });
      return;
    }

    this.active = true;
    this.vad.start();
    this.onStateChange?.(true);
  }

  stop(): void {
    this.active = false;
    if (this.vad) {
      // Release the mic while not listening; the model stays in memory.
      this.vad.destroy();
      this.vad = null;
    }
    this.speaking = false;
    this.resetUtterance();
    this.onStateChange?.(false);
  }

  private handleSpeechStart(): void {
    this.speaking = true;
    this.resetUtterance();
  }

  private handleFrame(frame: Float32Array): void {
    if (!this.speaking) return;

    // vad-web may reuse the frame buffer — copy before retaining.
    this.utterance.push(frame.slice());
    this.utteranceLength += frame.length;

    while (
      this.utteranceLength > MAX_UTTERANCE_SAMPLES &&
      this.utterance.length > 1
    ) {
      const dropped = this.utterance.shift();
      if (dropped) this.utteranceLength -= dropped.length;
    }

    const now = performanceNow();
    if (
      now - this.lastTranscribeAt >= TRANSCRIBE_INTERVAL_MS &&
      !this.pendingTranscription
    ) {
      this.lastTranscribeAt = now;
      this.enqueueTranscription(this.concatUtterance(), false);
    }
  }

  private handleSpeechEnd(audio: Float32Array): void {
    this.speaking = false;
    // Final, most-accurate pass on vad-web's padded segment. Always runs.
    this.enqueueTranscription(audio, true);
    this.resetUtterance();
  }

  private enqueueTranscription(pcm: Float32Array, final: boolean): void {
    if (pcm.length === 0) return;
    // Drop interim ticks while a transcription is in flight; always run finals.
    if (this.pendingTranscription && !final) return;

    this.pendingTranscription = true;
    this.transcribeChain = this.transcribeChain
      .then(() => this.transcribe(pcm))
      .then((text) => {
        const trimmed = text.trim();
        if (trimmed && this.active) this.onTranscript?.(trimmed);
      })
      .catch((err) => {
        console.error(`[STT ${this.info.id}] Transcription error:`, err);
      })
      .finally(() => {
        this.pendingTranscription = false;
      });
  }

  private resetUtterance(): void {
    this.utterance = [];
    this.utteranceLength = 0;
  }

  private concatUtterance(): Float32Array {
    const out = new Float32Array(this.utteranceLength);
    let offset = 0;
    for (const frame of this.utterance) {
      out.set(frame, offset);
      offset += frame.length;
    }
    return out;
  }

  private toSttError(err: unknown): STTError {
    const name = (err as { name?: string })?.name;
    if (name === "NotAllowedError" || name === "SecurityError") {
      return {
        type: "not-allowed",
        message: "Microphone access denied. Please allow microphone access.",
      };
    }
    if (name === "NotFoundError" || name === "OverconstrainedError") {
      return { type: "no-mic", message: "No microphone was found." };
    }
    return { type: "unknown", message: "Could not start the microphone." };
  }

  protected async isModelCached(cacheKey: string): Promise<boolean> {
    if (typeof caches === "undefined") return false;
    try {
      const cache = await caches.open("transformers-cache");
      const keys = await cache.keys();
      return keys.some((req) => req.url.includes(cacheKey));
    } catch {
      return false;
    }
  }
}

function performanceNow(): number {
  return typeof performance !== "undefined" ? performance.now() : 0;
}
