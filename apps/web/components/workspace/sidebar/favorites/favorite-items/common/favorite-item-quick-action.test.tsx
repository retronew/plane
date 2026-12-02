import { createRef } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { IFavorite } from "@plane/types";
import { FavoriteItemQuickAction } from "./favorite-item-quick-action";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useParams: () => ({ workspaceSlug: "ws-1" }),
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({
    getPartialProjectById: (id: string) =>
      id === "proj-1"
        ? {
            id: "proj-1",
            cycle_view: true,
            module_view: true,
            issue_views_view: true,
            page_view: true,
            intake_view: true,
          }
        : undefined,
  }),
}));

vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({ allowPermissions: () => true }),
}));

vi.mock("@plane/i18n", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => {
  pushMock.mockReset();
  vi.stubGlobal("PointerEvent", MouseEvent);
});

it("only reserves title space while the row is hovered, focused or its menu is open", () => {
  const props = {
    ref: createRef<HTMLDivElement>(),
    favorite: { id: "favorite-1" } as IFavorite,
    onChange: vi.fn(),
    handleRemoveFromFavorites: vi.fn(),
  };
  const { rerender } = render(<FavoriteItemQuickAction {...props} isMenuActive={false} />);
  expect(props.ref.current).not.toBeNull();
  const classes = props.ref.current!.className.split(" ");
  expect(classes).toContain("hidden");
  expect(classes).toContain("group-hover/project-item:flex");
  expect(classes).toContain("group-focus-within/project-item:flex");
  expect(classes).not.toContain("opacity-0");
  rerender(<FavoriteItemQuickAction {...props} isMenuActive />);
  expect(props.ref.current!.className.split(" ")).toContain("flex");
  expect(props.ref.current!.className.split(" ")).not.toContain("hidden");
});

it("shows project navigation and settings actions for favorited projects", async () => {
  const props = {
    ref: createRef<HTMLDivElement>(),
    favorite: {
      id: "favorite-proj",
      entity_type: "project",
      entity_identifier: "proj-1",
    } as IFavorite,
    onChange: vi.fn(),
    handleRemoveFromFavorites: vi.fn(),
  };
  render(<FavoriteItemQuickAction {...props} isMenuActive />);
  fireEvent.click(screen.getByRole("button", { name: "aria_labels.projects_sidebar.toggle_quick_actions_menu" }));
  expect(await screen.findByRole("menuitem", { name: "common.overview" })).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "sidebar.cycles" })).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "sidebar.modules" })).toBeTruthy();
  expect(screen.getByRole("menuitem", { name: "settings" })).toBeTruthy();
  fireEvent.click(screen.getByRole("menuitem", { name: "sidebar.cycles" }));
  expect(pushMock).toHaveBeenCalledWith("/ws-1/projects/proj-1/cycles");
});
