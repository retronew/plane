import { createElement } from "react";
import { Loader2, Trash2, Video } from "lucide-react";
import { createSlatePlugin, type SlateEditor, type SlatePlugin, type TElement } from "platejs";
import { PlateElement, toPlatePlugin, useEditorRef, useReadOnly, type PlateElementProps } from "platejs/react";
import { useTranslation } from "@plane/i18n";
import { setToast } from "@plane/blocks/toast";
import { type EditorAssets, useAssetUrl } from "./assets";
import { useSandboxAssetsContext } from "./image-plugin";
import { isVideoFile, transcodeVideoForWeb } from "./video-transcode";

export type SandboxVideoNode = TElement & {
  type: "sandboxVideo";
  src: string;
  name?: string;
  id?: string;
  width?: string | number;
  alignment?: "left" | "center" | "right";
  status?: "transcoding" | "uploading" | "uploaded";
  progress?: number;
};

const alignment = (value: unknown): "left" | "center" | "right" =>
  value === "center" || value === "right" ? value : "left";

export function SandboxVideoStaticElement({ element }: { element: TElement }) {
  const video = element as SandboxVideoNode;
  return createElement("video-component", {
    src: video.src,
    name: video.name ?? "",
    width: typeof video.width === "number" ? `${video.width}px` : (video.width ?? "100%"),
    alignment: alignment(video.alignment),
    id: video.id,
    status: "uploaded",
  });
}

export const BaseSandboxVideoPlugin: SlatePlugin = createSlatePlugin({
  key: "sandboxVideo",
  node: {
    type: "sandboxVideo",
    isElement: true,
    isVoid: true,
    component: SandboxVideoStaticElement,
  },
  parsers: {
    html: {
      deserializer: {
        rules: [{ validNodeName: "VIDEO-COMPONENT" }],
        parse: ({ element }) => ({
          type: "sandboxVideo",
          src: element.getAttribute("src") ?? "",
          name: element.getAttribute("name") ?? "",
          id: element.getAttribute("id") ?? undefined,
          width: element.getAttribute("width") ?? undefined,
          alignment: alignment(element.getAttribute("alignment")),
          status: "uploaded",
          children: [{ text: "" }],
        }),
      },
    },
  },
});

export function SandboxVideoElement(props: PlateElementProps) {
  const { element, children } = props;
  const video = element as SandboxVideoNode;
  const editor = useEditorRef();
  const readOnly = useReadOnly();
  const assets = useSandboxAssetsContext();
  const { t } = useTranslation();
  const url = useAssetUrl(assets, video.src);

  const removeNode = () => {
    const path = editor.api.findPath(element);
    if (path) editor.tf.removeNodes({ at: path });
  };

  const isProcessing = video.status === "transcoding" || video.status === "uploading" || !video.src;

  return (
    <PlateElement {...props} className="my-2">
      <div contentEditable={false} className="group relative inline-block w-full max-w-lg">
        {isProcessing ? (
          <div className="flex items-center gap-2 rounded-lg border border-subtle bg-layer-1 px-3 py-2.5 text-caption-md-regular text-secondary">
            <Loader2 className="size-4 shrink-0 animate-spin text-accent-primary" />
            <span className="truncate">
              {video.status === "transcoding"
                ? t("web.comment_video.transcoding", { progress: video.progress ?? 0 })
                : t("web.comment_video.uploading")}
            </span>
            {video.name && <span className="truncate text-tertiary">({video.name})</span>}
          </div>
        ) : url ? (
          <div className="overflow-hidden rounded-lg border border-subtle bg-layer-1">
            <video
              src={url}
              controls
              playsInline
              preload="metadata"
              className="block max-h-96 w-full bg-black"
              aria-label={video.name || t("web.comment_video.video_preview")}
            >
              <track kind="captions" />
            </video>
            {video.name && (
              <div className="flex items-center justify-between gap-2 border-t border-subtle px-2.5 py-1 text-caption-sm-regular text-tertiary">
                <span className="flex min-w-0 items-center gap-1.5 truncate">
                  <Video className="size-3.5 shrink-0" />
                  <span className="truncate">{video.name}</span>
                </span>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={removeNode}
                    aria-label={t("delete")}
                    className="rounded p-1 text-tertiary hover:bg-layer-2 hover:text-danger-primary"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-subtle bg-layer-1 px-3 py-2 text-caption-md-regular text-tertiary">
            <Video className="size-4 shrink-0" />
            <span className="truncate">{video.name || t("web.comment_video.loading")}</span>
          </div>
        )}
        {!readOnly && !isProcessing && !video.name && (
          <button
            type="button"
            onClick={removeNode}
            aria-label={t("delete")}
            className="shadow-sm absolute top-2 right-2 rounded bg-surface-1/80 p-1 text-secondary opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger-primary"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
      {children}
    </PlateElement>
  );
}

export const SandboxVideoPlugin = toPlatePlugin(BaseSandboxVideoPlugin).withComponent(SandboxVideoElement);

function updateVideoPlaceholder(editor: SlateEditor, blockId: string, patch: Partial<SandboxVideoNode>) {
  for (const [node, path] of editor.api.nodes({
    match: (n) => (n as SandboxVideoNode).type === "sandboxVideo" && (n as SandboxVideoNode).id === blockId,
  })) {
    if (node) {
      editor.tf.setNodes(patch, { at: path });
      return;
    }
  }
}

function removeVideoPlaceholder(editor: SlateEditor, blockId: string) {
  for (const [, path] of editor.api.nodes({
    match: (n) => (n as SandboxVideoNode).type === "sandboxVideo" && (n as SandboxVideoNode).id === blockId,
  })) {
    editor.tf.removeNodes({ at: path });
    return;
  }
}

export async function insertSandboxVideo(editor: SlateEditor, assets: EditorAssets, file: File): Promise<void> {
  if (!isVideoFile(file)) return;
  const maxFileSize = assets.fileHandler.validation.maxFileSize;
  if (file.size > maxFileSize) {
    setToast({
      type: "error",
      title: "Video too large",
      message: `Maximum file size is ${Math.round(maxFileSize / (1024 * 1024))}MB.`,
    });
    return;
  }

  const blockId = crypto.randomUUID();
  editor.tf.insertNodes<SandboxVideoNode>({
    type: "sandboxVideo",
    id: blockId,
    src: "",
    name: file.name,
    alignment: "left",
    status: "transcoding",
    progress: 0,
    children: [{ text: "" }],
  });

  try {
    await assets.trackUpload(async () => {
      const readyFile = await transcodeVideoForWeb(file, {
        maxFileSize,
        onProgress: (progress) => {
          updateVideoPlaceholder(editor, blockId, { status: "transcoding", progress });
        },
      });
      updateVideoPlaceholder(editor, blockId, { status: "uploading", name: readyFile.name, progress: 100 });
      const assetId = await assets.uploadVideo(blockId, readyFile);
      updateVideoPlaceholder(editor, blockId, {
        src: assetId,
        name: readyFile.name,
        status: "uploaded",
        progress: undefined,
      });
    });
  } catch (error) {
    removeVideoPlaceholder(editor, blockId);
    const message =
      error instanceof Error && error.message === "VIDEO_FILE_TOO_LARGE"
        ? `Maximum file size is ${Math.round(maxFileSize / (1024 * 1024))}MB.`
        : "Failed to process or upload video.";
    setToast({
      type: "error",
      title: "Video upload failed",
      message,
    });
  }
}
