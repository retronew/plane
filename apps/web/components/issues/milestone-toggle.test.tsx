import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IssueMilestoneToggle } from "./milestone-toggle";

vi.mock("@plane/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("@makeplane/propel/components/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe("IssueMilestoneToggle", () => {
  it("calls onToggle and stops propagation on click", () => {
    const onParentClick = vi.fn();
    const onToggle = vi.fn();

    render(
      <a href="#row" onClick={onParentClick}>
        <IssueMilestoneToggle isMilestone={false} onToggle={onToggle} />
      </a>
    );

    const button = screen.getByRole("button", { name: "issue_milestone.mark" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);

    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onParentClick).not.toHaveBeenCalled();
  });

  it("renders marked state and unmark label when active", () => {
    const onToggle = vi.fn();
    render(<IssueMilestoneToggle isMilestone onToggle={onToggle} variant="pill" />);

    const button = screen.getByRole("button", { name: "issue_milestone.unmark" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.textContent).toContain("issue_milestone.marked");
  });

  it("does not trigger onToggle when disabled", () => {
    const onToggle = vi.fn();
    render(<IssueMilestoneToggle isMilestone disabled onToggle={onToggle} />);

    const button = screen.getByRole("button", { name: "issue_milestone.label" });
    fireEvent.click(button);

    expect(onToggle).not.toHaveBeenCalled();
  });
});
