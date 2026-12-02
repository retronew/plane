import { render, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AutoBlockAutomation } from "./auto-block-automation";

beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
});

const mockProject = {
  id: "proj-1",
  auto_block_overdue: false,
  auto_block_state: null,
  auto_block_project_status: null,
  auto_unblock_project_status: null,
};

vi.mock("react-router", () => ({
  useParams: () => ({ workspaceSlug: "ws-1" }),
}));

vi.mock("swr", () => ({
  default: () => ({
    data: [
      { id: "status-exec", name: "进行中", group: "execution", kind: "status", color: "#00f", sort_order: 1 },
      { id: "status-block", name: "阻塞中", group: "monitoring", kind: "status", color: "#f00", sort_order: 2 },
    ],
  }),
}));

vi.mock("@/hooks/store/use-project", () => ({
  useProject: () => ({ currentProjectDetails: mockProject }),
}));

vi.mock("@/hooks/store/use-project-state", () => ({
  useProjectState: () => ({
    projectStates: [
      { id: "state-todo", name: "待办", group: "unstarted", color: "#aaa" },
      { id: "state-blocked", name: "阻塞中", group: "started", icon: "blocked", color: "#f50" },
    ],
  }),
}));

vi.mock("@/hooks/store/user", () => ({
  useUserPermissions: () => ({ allowPermissions: () => true }),
}));

describe("AutoBlockAutomation", () => {
  it("toggles auto_block_overdue with inferred defaults when enabled", () => {
    const handleChange = vi.fn().mockResolvedValue(undefined);
    const { getByRole } = render(<AutoBlockAutomation handleChange={handleChange} />);
    const toggle = getByRole("switch");
    fireEvent.click(toggle);
    expect(handleChange).toHaveBeenCalledWith({
      auto_block_overdue: true,
      auto_block_state: "state-blocked",
      auto_block_project_status: "status-block",
      auto_unblock_project_status: "status-exec",
    });
  });
});
