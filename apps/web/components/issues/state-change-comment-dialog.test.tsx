import type { ReactNode } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestStateChangeComment, StateChangeCommentDialog } from "./state-change-comment-dialog";

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/hooks/store/use-editor-asset", () => ({
  useEditorAsset: () => ({ uploadEditorAsset: vi.fn().mockResolvedValue("asset-1") }),
}));
vi.mock("@makeplane/propel/components/dialog", () => {
  const Part = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Dialog: ({ open, children }: { open: boolean; children?: ReactNode }) =>
      open ? <dialog open>{children}</dialog> : null,
    DialogContent: Part,
    DialogMain: Part,
    DialogHeader: Part,
    DialogHeading: Part,
    DialogTitle: Part,
    DialogBody: Part,
    DialogActions: Part,
  };
});
vi.mock("@makeplane/propel/components/button", () => ({
  Button: ({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) => (
    <button disabled={disabled} onClick={onClick}>
      {label}
    </button>
  ),
}));
vi.mock("@/components/editor/lite-text", () => ({
  LiteTextEditor: ({ onChange }: { onChange?: (json: object, html: string) => void }) => (
    <textarea
      aria-label="comment-editor"
      onChange={(e) => onChange?.({}, e.target.value ? `<p>${e.target.value}</p>` : "<p></p>")}
    />
  ),
}));

describe("StateChangeCommentDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens on request, requires non-empty comment, and resolves with comment html on submit", async () => {
    render(<StateChangeCommentDialog />);

    let pendingPromise!: Promise<unknown>;
    act(() => {
      pendingPromise = requestStateChangeComment({
        workspaceSlug: "w",
        projectId: "p",
        issueId: "i",
        fromStateName: "OPEN",
        toStateName: "Fixed",
      });
    });

    expect(screen.getByRole("dialog")).toBeTruthy();
    const submitBtn = screen.getByRole("button", { name: "web.state_change_comment.submit" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("comment-editor"), { target: { value: "Fixed in PR" } });
    expect(submitBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(submitBtn);
    });

    await expect(pendingPromise).resolves.toEqual({
      commentHtml: "<p>Fixed in PR</p>",
      commentJson: {},
      assetIds: [],
    });
  });

  it("resolves null when cancelled", async () => {
    render(<StateChangeCommentDialog />);

    let pendingPromise!: Promise<unknown>;
    act(() => {
      pendingPromise = requestStateChangeComment({
        workspaceSlug: "w",
        projectId: "p",
        issueId: "i",
      });
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "cancel" }));
    });

    await expect(pendingPromise).resolves.toBeNull();
  });
});
