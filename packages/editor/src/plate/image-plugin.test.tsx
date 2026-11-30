import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { PlateEditorWithRef } from "./editor";
import type { PlateEditorProps } from "./types";

const setReferenceCalls: Array<unknown> = [];

vi.mock("@platejs/floating", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@platejs/floating")>();
  return {
    ...actual,
    useFloating: (...args: Parameters<typeof actual.useFloating>) => {
      const result = actual.useFloating(...args);
      const originalSetReference = result.refs.setReference;
      if (!(originalSetReference as unknown as { __spied?: boolean }).__spied) {
        const wrapped = (node: Parameters<typeof originalSetReference>[0]) => {
          setReferenceCalls.push(node);
          return originalSetReference(node);
        };
        (wrapped as unknown as { __spied?: boolean }).__spied = true;
        result.refs.setReference = wrapped;
      }
      return result;
    },
  };
});

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
afterEach(() => {
  cleanup();
  setReferenceCalls.length = 0;
});

function makeProps(initialValue: string): PlateEditorProps {
  return {
    id: "image-ref-loop-test",
    initialValue,
    editable: true,
    disabledExtensions: [],
    flaggedExtensions: [],
    fileHandler: {
      assetsUploadStatus: {},
      cancel: vi.fn(),
      checkIfAssetExists: async () => true,
      delete: vi.fn(),
      restore: vi.fn(),
      getAssetSrc: async (id: string) => `https://example.com/${id}.png`,
      getAssetDownloadSrc: async (id: string) => `https://example.com/${id}.png`,
      upload: async () => "asset",
      duplicate: async () => "asset",
      validation: { maxFileSize: 1000 },
    },
    mentionHandler: { renderComponent: () => null },
    getEditorMetaData: () => ({ file_assets: [], user_mentions: [] }),
    extendedEditorProps: {},
  } as unknown as PlateEditorProps;
}

it("keeps img setReference stable across re-renders to prevent React #185 update loops", async () => {
  const html =
    '<p>Before</p><image-component src="asset-1" width="35%" height="auto" alignment="left" id="img-1"></image-component>';
  const view = render(<PlateEditorWithRef {...makeProps(html)} />);

  const img = await waitFor(() => {
    const el = view.container.querySelector("img");
    expect(el).not.toBeNull();
    return el!;
  });

  expect(img.getAttribute("src")).toBe("https://example.com/asset-1.png");
  expect(img.getAttribute("data-image-drag-source")).toBe("true");
  const initialCalls = setReferenceCalls.length;
  expect(setReferenceCalls).toContain(img);

  // Trigger re-renders of SandboxImageElement (clicking image selects it and toggles toolbar state).
  fireEvent.click(img.closest("button")!);
  await waitFor(() => {
    expect(view.container.querySelector("img")).not.toBeNull();
  });

  // setReference must NOT detach with null and reattach on re-render.
  expect(setReferenceCalls.slice(initialCalls)).toEqual([]);
});
