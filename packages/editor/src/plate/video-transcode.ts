const WEB_NATIVE_VIDEO_MIME_TYPES = new Set(["video/mp4", "video/webm"]);
const VIDEO_EXTENSION_PATTERN = /\.(mp4|mov|webm|mkv|m4v|ogv|ogg)$/i;

export type TVideoTranscodeOptions = {
  maxFileSize?: number;
  onProgress?: (percent: number) => void;
};

export function isVideoFile(file: Pick<File, "name" | "type">): boolean {
  return file.type.startsWith("video/") || VIDEO_EXTENSION_PATTERN.test(file.name);
}

function replaceExtensionWithMp4(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, "");
  return `${base || "video"}.mp4`;
}

function supportsWebCodecs(): boolean {
  return typeof globalThis !== "undefined" && "VideoEncoder" in globalThis && "VideoDecoder" in globalThis;
}

/**
 * Converts browser-incompatible video files (e.g. MOV, MKV, HEVC) into a web-playable
 * H.264/AAC MP4 with fastStart using mediabunny + WebCodecs.
 * Already web-playable H.264/AAC MP4 files are returned directly without re-encoding.
 */
export async function transcodeVideoForWeb(file: File, options: TVideoTranscodeOptions = {}): Promise<File> {
  const { maxFileSize, onProgress } = options;
  if (maxFileSize && file.size > maxFileSize) {
    throw new Error("VIDEO_FILE_TOO_LARGE");
  }

  if (!supportsWebCodecs()) {
    if (WEB_NATIVE_VIDEO_MIME_TYPES.has(file.type)) return file;
    throw new Error("VIDEO_TRANSCODE_UNSUPPORTED");
  }

  const mediabunny = await import("mediabunny");
  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } = mediabunny;

  let input: InstanceType<typeof Input> | null = null;
  try {
    input = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(file),
    });

    const videoTrack = await input.getPrimaryVideoTrack();
    const audioTrack = await input.getPrimaryAudioTrack();

    // Fast path: standard H.264 + AAC (or no audio) MP4 is already universally web-playable.
    const isAlreadyWebMp4 =
      file.type === "video/mp4" && videoTrack?.codec === "avc" && (!audioTrack || audioTrack.codec === "aac");
    if (isAlreadyWebMp4) {
      onProgress?.(100);
      return file;
    }

    const target = new BufferTarget();
    const output = new Output({
      format: new Mp4OutputFormat({ fastStart: "in-memory" }),
      target,
    });

    const conversion = await Conversion.init({
      input,
      output,
      video: { codec: "avc" },
      audio: audioTrack ? { codec: "aac" } : { discard: true },
    });

    if (!conversion.isValid) {
      if (WEB_NATIVE_VIDEO_MIME_TYPES.has(file.type)) return file;
      throw new Error("VIDEO_TRANSCODE_FAILED");
    }

    if (onProgress) {
      conversion.onProgress = (progress) => {
        onProgress(Math.max(0, Math.min(100, Math.round(progress * 100))));
      };
    }

    await conversion.execute();

    if (!target.buffer) {
      if (WEB_NATIVE_VIDEO_MIME_TYPES.has(file.type)) return file;
      throw new Error("VIDEO_TRANSCODE_FAILED");
    }

    const mp4File = new File([target.buffer], replaceExtensionWithMp4(file.name), {
      type: "video/mp4",
      lastModified: Date.now(),
    });

    if (maxFileSize && mp4File.size > maxFileSize) {
      throw new Error("VIDEO_FILE_TOO_LARGE");
    }

    onProgress?.(100);
    return mp4File;
  } catch (error) {
    if (error instanceof Error && error.message === "VIDEO_FILE_TOO_LARGE") throw error;
    if (WEB_NATIVE_VIDEO_MIME_TYPES.has(file.type)) {
      return file;
    }
    throw error;
  } finally {
    input?.dispose();
  }
}
