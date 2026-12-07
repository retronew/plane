import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import {
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogHeading,
  DialogMain,
  DialogTitle,
} from "@makeplane/propel/components/dialog";
import type { EditorRefApi } from "@plane/editor";
import { useTranslation } from "@plane/i18n";
import { EFileAssetType } from "@plane/types";
import { isCommentEmpty } from "@plane/utils";
import { LiteTextEditor } from "@/components/editor/lite-text";
import { useEditorAsset } from "@/hooks/store/use-editor-asset";

export type TStateChangeCommentRequest = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  fromStateName?: string;
  toStateName?: string;
};

export type TStateChangeCommentResult = {
  commentHtml: string;
  commentJson?: Record<string, unknown>;
  assetIds: string[];
};

type TPendingRequest = {
  request: TStateChangeCommentRequest;
  resolve: (result: TStateChangeCommentResult | null) => void;
};

type TListener = (pending: TPendingRequest | null) => void;

let activeListener: TListener | null = null;
let currentPending: TPendingRequest | null = null;

export function requestStateChangeComment(
  request: TStateChangeCommentRequest
): Promise<TStateChangeCommentResult | null> {
  if (!activeListener) return Promise.resolve(null);
  if (currentPending) {
    currentPending.resolve(null);
    currentPending = null;
  }
  return new Promise((resolve) => {
    currentPending = { request, resolve };
    activeListener?.(currentPending);
  });
}

export function StateChangeCommentDialog() {
  const { t } = useTranslation();
  const { uploadEditorAsset } = useEditorAsset();
  const [pending, setPending] = useState<TPendingRequest | null>(null);
  const [commentHtml, setCommentHtml] = useState("<p></p>");
  const [commentJson, setCommentJson] = useState<Record<string, unknown> | undefined>(undefined);
  const [assetIds, setAssetIds] = useState<string[]>([]);
  const editorRef = useRef<EditorRefApi>(null);

  useEffect(() => {
    activeListener = (next) => {
      setCommentHtml("<p></p>");
      setCommentJson(undefined);
      setAssetIds([]);
      setPending(next);
    };
    return () => {
      activeListener = null;
      if (currentPending) {
        currentPending.resolve(null);
        currentPending = null;
      }
    };
  }, []);

  const close = useCallback((result: TStateChangeCommentResult | null) => {
    const target = currentPending;
    currentPending = null;
    setPending(null);
    target?.resolve(result);
  }, []);

  const handleSubmit = useCallback(() => {
    if (isCommentEmpty(commentHtml)) return;
    if (editorRef.current && !editorRef.current.isEditorReadyToDiscard()) return;
    close({
      commentHtml,
      commentJson,
      assetIds,
    });
  }, [assetIds, close, commentHtml, commentJson]);

  const handleUploadFile = useCallback(
    async (blockId: string, file: File): Promise<string> => {
      if (!pending) throw new Error("No active state change request");
      const assetId = await uploadEditorAsset({
        blockId,
        data: { entity_identifier: "", entity_type: EFileAssetType.COMMENT_DESCRIPTION },
        file,
        projectId: pending.request.projectId,
        workspaceSlug: pending.request.workspaceSlug,
      });
      setAssetIds((prev) => (prev.includes(assetId) ? prev : [...prev, assetId]));
      return assetId;
    },
    [pending, uploadEditorAsset]
  );

  const isEmpty = isCommentEmpty(commentHtml);

  return (
    <Dialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) close(null);
      }}
    >
      <DialogContent size="md">
        <DialogMain>
          <DialogHeader>
            <DialogHeading>
              <DialogTitle>{t("web.state_change_comment.dialog_title")}</DialogTitle>
            </DialogHeading>
          </DialogHeader>
          <DialogBody>
            {pending && (
              <div className="space-y-3">
                <p className="text-body-xs-regular text-secondary">
                  {t("web.state_change_comment.dialog_description")}
                </p>
                {(pending.request.fromStateName || pending.request.toStateName) && (
                  <div className="inline-flex items-center gap-2 rounded-md border border-subtle bg-layer-1 px-2.5 py-1 text-caption-md-medium text-primary">
                    <span>{pending.request.fromStateName ?? "—"}</span>
                    <ArrowRight className="size-3.5 text-tertiary" />
                    <span>{pending.request.toStateName ?? "—"}</span>
                  </div>
                )}
                <LiteTextEditor
                  key={`${pending.request.issueId}-${pending.request.toStateName ?? ""}`}
                  ref={editorRef}
                  id={`state-change-comment-${pending.request.issueId}`}
                  workspaceSlug={pending.request.workspaceSlug}
                  projectId={pending.request.projectId}
                  initialValue="<p></p>"
                  placeholder={t("web.state_change_comment.placeholder")}
                  editable
                  showSubmitButton={false}
                  uploadFile={handleUploadFile}
                  onChange={(json, html) => {
                    setCommentJson(json as Record<string, unknown>);
                    setCommentHtml(html);
                  }}
                  onEnterKeyPress={(e) => {
                    if (e && !e.shiftKey && !isEmpty) {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                />
              </div>
            )}
          </DialogBody>
          <DialogActions>
            <Button stretch="auto" variant="ghost" size="md" label={t("cancel")} onClick={() => close(null)} />
            <Button
              stretch="auto"
              variant="primary"
              size="md"
              disabled={isEmpty}
              label={t("web.state_change_comment.submit")}
              onClick={handleSubmit}
            />
          </DialogActions>
        </DialogMain>
      </DialogContent>
    </Dialog>
  );
}
