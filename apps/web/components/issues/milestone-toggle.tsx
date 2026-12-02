import type { CSSProperties, MouseEvent } from "react";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { DiamondFilled, DiamondOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone, TIssue } from "@plane/types";
import { cn } from "@plane/utils";
import { useIssues } from "@/hooks/store/use-issues";
import { useIssueStoreType } from "@/hooks/use-issue-layout-store";
import { projectMilestonesKey, projectMilestoneService } from "@/services/project/project-milestone.service";

export const DEFAULT_MILESTONE_COLOR = "#f59e0b";

/** Warm amber highlight for key milestone rows in List & Spreadsheet views (light & dark safe). */
export const ISSUE_MILESTONE_ROW_CLASS =
  "bg-[#fef9e7]! hover:bg-[#fdf3d0]! dark:bg-[#f59e0b]/12! dark:hover:bg-[#f59e0b]/18! shadow-[inset_3px_0_0_0_#f59e0b]";

/** Warm amber tint for Spreadsheet row cells (without duplicating the leading accent bar on every td). */
export const ISSUE_MILESTONE_SPREADSHEET_ROW_CLASS =
  "bg-[#fef9e7]! hover:bg-[#fdf3d0]! dark:bg-[#f59e0b]/12! dark:hover:bg-[#f59e0b]/18!";

/** Warm amber card highlight for key milestones in Kanban view. */
export const ISSUE_MILESTONE_CARD_CLASS =
  "bg-[#fef9e7]! border-[#f59e0b]/45! dark:bg-[#f59e0b]/12! dark:border-[#f59e0b]/40!";

export function getMilestoneHighlightStyle(
  color: string | null | undefined,
  variant: "row" | "card" | "spreadsheet"
): CSSProperties | undefined {
  const c = color?.trim();
  if (!c) return undefined;
  const bg = `color-mix(in srgb, ${c} 11%, transparent)`;
  if (variant === "card") {
    return {
      backgroundColor: bg,
      borderColor: `color-mix(in srgb, ${c} 45%, transparent)`,
    };
  }
  if (variant === "spreadsheet") {
    return { backgroundColor: bg };
  }
  return {
    backgroundColor: bg,
    boxShadow: `inset 3px 0 0 0 ${c}`,
  };
}

export function useIssueMilestoneHighlight(
  issue: Pick<TIssue, "project_id" | "is_milestone" | "milestone_id"> | undefined,
  suppressed = false
): {
  active: boolean;
  color: string | null;
  rowStyle: CSSProperties | undefined;
  cardStyle: CSSProperties | undefined;
  spreadsheetStyle: CSSProperties | undefined;
} {
  const { workspaceSlug } = useParams();
  const storeType = useIssueStoreType();
  const {
    issuesFilter: { issueFilters },
  } = useIssues(storeType);

  const highlightEnabled = issueFilters?.displayFilters?.milestone_highlight ?? true;
  const slug = workspaceSlug?.toString();
  const projectId = issue?.project_id ?? undefined;
  const hasLinkedMilestone = Boolean(issue?.milestone_id);

  const { data: milestones = [] } = useSWR<IProjectMilestone[]>(
    highlightEnabled && !suppressed && hasLinkedMilestone && slug && projectId
      ? projectMilestonesKey(slug, projectId)
      : null,
    () => (slug && projectId ? projectMilestoneService.list(slug, projectId) : Promise.resolve([])),
    { revalidateOnFocus: false }
  );

  if (!issue || suppressed || !highlightEnabled) {
    return { active: false, color: null, rowStyle: undefined, cardStyle: undefined, spreadsheetStyle: undefined };
  }

  if (issue.milestone_id) {
    const linked = milestones.find((m) => m.id === issue.milestone_id);
    const color = linked?.color || DEFAULT_MILESTONE_COLOR;
    return {
      active: true,
      color,
      rowStyle: getMilestoneHighlightStyle(color, "row"),
      cardStyle: getMilestoneHighlightStyle(color, "card"),
      spreadsheetStyle: getMilestoneHighlightStyle(color, "spreadsheet"),
    };
  }

  if (issue.is_milestone) {
    return {
      active: true,
      color: DEFAULT_MILESTONE_COLOR,
      rowStyle: getMilestoneHighlightStyle(DEFAULT_MILESTONE_COLOR, "row"),
      cardStyle: getMilestoneHighlightStyle(DEFAULT_MILESTONE_COLOR, "card"),
      spreadsheetStyle: getMilestoneHighlightStyle(DEFAULT_MILESTONE_COLOR, "spreadsheet"),
    };
  }

  return { active: false, color: null, rowStyle: undefined, cardStyle: undefined, spreadsheetStyle: undefined };
}

type IssueMilestoneToggleProps = {
  isMilestone: boolean;
  disabled?: boolean;
  onToggle: () => void;
  /** Keep the button subtle until row/card hover when not marked. */
  revealOnGroupHover?: boolean;
  variant?: "icon" | "pill";
  className?: string;
};

export function IssueMilestoneToggle({
  isMilestone,
  disabled = false,
  onToggle,
  revealOnGroupHover = false,
  variant = "icon",
  className,
}: IssueMilestoneToggleProps) {
  const { t } = useTranslation();
  const label = disabled
    ? t("issue_milestone.label")
    : isMilestone
      ? t("issue_milestone.unmark")
      : t("issue_milestone.mark");

  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    onToggle();
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        data-milestone-toggle=""
        aria-pressed={isMilestone}
        aria-label={label}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          "inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-12 font-medium transition-colors",
          isMilestone
            ? "border-[#f59e0b]/50 bg-[#fef9e7] text-[#b45309] hover:bg-[#fdf3d0] dark:border-[#f59e0b]/40 dark:bg-[#f59e0b]/15 dark:text-[#fbbf24] dark:hover:bg-[#f59e0b]/25"
            : "border-transparent bg-transparent text-tertiary hover:bg-layer-1 hover:text-primary",
          disabled && "cursor-not-allowed opacity-60",
          className
        )}
      >
        {isMilestone ? (
          <DiamondFilled className="size-3.5 shrink-0 fill-current text-[#d97706] dark:text-[#fbbf24]" />
        ) : (
          <DiamondOutline className="size-3.5 shrink-0 text-placeholder" />
        )}
        <span>{isMilestone ? t("issue_milestone.marked") : t("issue_milestone.unmarked")}</span>
      </button>
    );
  }

  return (
    <Tooltip label={label}>
      <button
        type="button"
        data-milestone-toggle=""
        aria-pressed={isMilestone}
        aria-label={label}
        disabled={disabled}
        onClick={handleClick}
        className={cn(
          "inline-flex size-6 shrink-0 items-center justify-center rounded-sm transition-all focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-[#f59e0b] focus-visible:outline-none",
          isMilestone
            ? "bg-[#f59e0b]/15 text-[#d97706] hover:bg-[#f59e0b]/25 dark:bg-[#f59e0b]/20 dark:text-[#fbbf24]"
            : "text-placeholder hover:bg-layer-1 hover:text-[#d97706]",
          revealOnGroupHover &&
            !isMilestone &&
            "opacity-0 group-focus-within/list-block:opacity-100 group-hover:opacity-100 group-hover/list-block:opacity-100",
          disabled && !isMilestone && "hidden",
          disabled && isMilestone && "cursor-default",
          className
        )}
      >
        {isMilestone ? <DiamondFilled className="size-3.5 fill-current" /> : <DiamondOutline className="size-3.5" />}
      </button>
    </Tooltip>
  );
}
