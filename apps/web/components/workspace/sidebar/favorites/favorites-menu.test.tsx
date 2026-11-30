import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SidebarFavoritesMenu } from "./favorites-menu";

const mocks = vi.hoisted(() => ({
  moveFavoriteToFolder: vi.fn().mockResolvedValue(undefined),
  reOrderFavorite: vi.fn().mockResolvedValue(undefined),
  removeFromFavoriteFolder: vi.fn().mockResolvedValue(undefined),
  getInstructionFromPayload: vi.fn(),
  folderDropHandler: undefined as ((self: unknown, source: unknown, location: unknown) => void) | undefined,
}));

vi.mock("mobx-react", () => ({ observer: (component: unknown) => component }));
vi.mock("next/navigation", () => ({ useParams: () => ({ workspaceSlug: "workspace" }) }));
vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@plane/blocks/toast", () => ({ setToast: vi.fn() }));
vi.mock("@/hooks/use-local-storage", () => ({ default: () => ({ storedValue: true, setValue: vi.fn() }) }));
vi.mock("@makeplane/propel/components/collapsible", () => ({
  Collapsible: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./favorites.helpers", () => ({ getInstructionFromPayload: mocks.getInstructionFromPayload }));
vi.mock("./new-fav-folder", () => ({ NewFavoriteFolder: () => null }));
vi.mock("./favorite-folder", () => ({
  FavoriteFolder: ({
    favorite,
    handleDrop,
  }: {
    favorite: { id: string };
    handleDrop: (self: unknown, source: unknown, location: unknown) => void;
  }) => {
    mocks.folderDropHandler = handleDrop;
    return <div>{favorite.id}</div>;
  },
}));
vi.mock("./favorite-items", () => ({
  FavoriteRoot: ({ favorite }: { favorite: { id: string } }) => <div>{favorite.id}</div>,
}));
vi.mock("@/hooks/store/use-favorite", () => ({
  useFavorite: () => ({
    groupedFavorites: {
      folder: { id: "folder", is_folder: true, sequence: 2 },
      item: { id: "item", is_folder: false, sequence: 1 },
    },
    moveFavoriteToFolder: mocks.moveFavoriteToFolder,
    reOrderFavorite: mocks.reOrderFavorite,
    removeFromFavoriteFolder: mocks.removeFromFavoriteFolder,
  }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.folderDropHandler = undefined;
});

it("renders mixed favorite folders and items without a missing-key warning", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(<SidebarFavoritesMenu />);
    expect(screen.getByText("folder")).toBeTruthy();
    expect(screen.getByText("item")).toBeTruthy();
    expect(error).not.toHaveBeenCalled();
  } finally {
    error.mockRestore();
  }
});

it("moves a favorite item into a folder even when the outer menu drop target is also in dropTargets", () => {
  mocks.getInstructionFromPayload.mockReturnValue("make-child");
  render(<SidebarFavoritesMenu />);
  expect(mocks.folderDropHandler).toBeDefined();

  const folderTarget = { data: { id: "folder", isGroup: true, isChild: false } };
  const outerMenuTarget = { data: {} };
  const sourceItem = { data: { id: "item", isGroup: false, isChild: false, parentId: undefined } };
  mocks.folderDropHandler!(folderTarget, sourceItem, {
    current: { dropTargets: [folderTarget, outerMenuTarget] },
  });

  expect(mocks.moveFavoriteToFolder).toHaveBeenCalledWith("workspace", "item", { parent: "folder" });
});
