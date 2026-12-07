import { describe, expect, it, vi } from "vitest";
import { htmlToSlate, slateToHtml } from "./convert";
import { isVideoFile, transcodeVideoForWeb } from "../plate/video-transcode";

describe("video-component HTML/Slate round-trip", () => {
  it("parses and serializes <video-component> cleanly", () => {
    const html =
      '<video-component src="asset-123" name="demo.mp4" id="v1" alignment="left" status="uploaded"></video-component>';
    const slate = htmlToSlate(html);
    expect(slate).toHaveLength(1);
    expect(slate[0]).toMatchObject({
      type: "sandboxVideo",
      src: "asset-123",
      name: "demo.mp4",
      id: "v1",
    });
    const out = slateToHtml(slate);
    expect(out).toContain("<video-component");
    expect(out).toContain('src="asset-123"');
    expect(out).toContain('name="demo.mp4"');
  });
});

describe("video-transcode helpers", () => {
  it("detects video files by MIME type or extension", () => {
    expect(isVideoFile({ name: "clip.mov", type: "video/quicktime" })).toBe(true);
    expect(isVideoFile({ name: "clip.mkv", type: "" })).toBe(true);
    expect(isVideoFile({ name: "photo.png", type: "image/png" })).toBe(false);
  });

  it("rejects files exceeding maxFileSize", async () => {
    const file = new File([new Uint8Array(20)], "big.mp4", { type: "video/mp4" });
    await expect(transcodeVideoForWeb(file, { maxFileSize: 10 })).rejects.toThrow("VIDEO_FILE_TOO_LARGE");
  });

  it("falls back to original MP4 when WebCodecs is unavailable", async () => {
    const file = new File([new Uint8Array(8)], "clip.mp4", { type: "video/mp4" });
    vi.stubGlobal("VideoEncoder", undefined);
    vi.stubGlobal("VideoDecoder", undefined);
    // In Node/jsdom VideoEncoder/VideoDecoder are not in globalThis by default
    delete (globalThis as Record<string, unknown>).VideoEncoder;
    delete (globalThis as Record<string, unknown>).VideoDecoder;
    const out = await transcodeVideoForWeb(file);
    expect(out).toBe(file);
    vi.unstubAllGlobals();
  });
});
