import {
  pipeline,
  type AutomaticSpeechRecognitionPipeline,
  type DataType,
} from "@huggingface/transformers";
import { getDevice } from "../../tts";
import { BaseSttProvider } from "../base-stt-provider";
import type { STTProviderInfo } from "../types";

const MODEL_ID = "onnx-community/moonshine-base-ONNX";

export class MoonshineProvider extends BaseSttProvider {
  private pipe: AutomaticSpeechRecognitionPipeline | null = null;

  readonly info: STTProviderInfo = {
    id: "moonshine",
    name: "Moonshine",
    supportsOfflineUse: true,
  };

  get isModelLoaded(): boolean {
    return this.pipe !== null;
  }

  protected async loadModel(): Promise<void> {
    const isCached = await this.isModelCached("moonshine-base");
    this.onLoadProgress?.({ status: isCached ? "loading" : "downloading" });

    const device = await getDevice();
    const dtype: DataType = device === "webgpu" ? "fp32" : "q8";

    this.pipe = await pipeline<"automatic-speech-recognition">(
      "automatic-speech-recognition",
      MODEL_ID,
      {
        device,
        dtype,
        progress_callback: (data: { status: string; progress?: number }) => {
          if (data.status === "progress" && data.progress !== undefined) {
            this.onLoadProgress?.({
              status: isCached ? "loading" : "downloading",
              progress: data.progress,
            });
          }
        },
      },
    );

    this.onLoadProgress?.({ status: "ready" });
  }

  protected async transcribe(pcm: Float32Array): Promise<string> {
    if (!this.pipe) return "";
    const output = await this.pipe(pcm);
    if (Array.isArray(output)) {
      return output.map((chunk) => chunk.text).join(" ");
    }
    return output.text ?? "";
  }
}
