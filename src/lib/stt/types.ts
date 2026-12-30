// Only Moonshine remains — it's fast enough to stream in real time. Whisper
// was dropped (too slow for rolling re-transcription).
export type STTEngineType = "moonshine";

export type STTLoadStatus = "downloading" | "loading" | "ready";

export type STTLoadProgress = {
  status: STTLoadStatus;
  progress?: number;
};

export type STTErrorType = "not-allowed" | "no-mic" | "unsupported" | "unknown";

export interface STTError {
  type: STTErrorType;
  message: string;
}

export interface STTProviderInfo {
  id: STTEngineType;
  name: string;
  supportsOfflineUse: boolean;
}

/**
 * A speech-to-text provider that runs fully on-device in the browser.
 *
 * Unlike the Web Speech Recognition API (which streams audio to a
 * Google-hosted service only available in Chrome), these providers capture the
 * mic locally, segment it with a voice-activity detector, and transcribe each
 * spoken phrase with a local ML model — so they work in every browser,
 * including Arc/Brave/Electron.
 */
export interface STTProvider {
  readonly info: STTProviderInfo;

  /** Load the transcription model. Idempotent; safe to call repeatedly. */
  init(): Promise<void>;
  /** Acquire the mic and begin listening. Requests mic permission if needed. */
  start(): Promise<void>;
  /** Release the mic and stop listening. Keeps the model in memory. */
  stop(): void;

  /** Fired once per finalized speech segment with its transcript. */
  onTranscript?: (text: string) => void;
  onError?: (error: STTError) => void;
  onStateChange?: (listening: boolean) => void;
  onLoadProgress?: (progress: STTLoadProgress) => void;
}
