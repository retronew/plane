/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { SyntheticEvent } from "react";
import { observer } from "mobx-react";
import { Flag } from "lucide-react";
import { Icon } from "@makeplane/propel/components/icon";
import { LinearProgress } from "@makeplane/propel/components/linear-progress";
import { Menu, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import {
  CalendarOutline,
  DeleteOutline,
  EditOutline,
  MoreHorizontalOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
import { ActionMenuContent } from "@plane/blocks/common";
import { DateSelect } from "@plane/blocks/property-select";
import { translate, useTranslation } from "@plane/i18n";
import type { IProjectMilestone, TProjectMilestoneStatus } from "@plane/types";
import { getDate, renderFormattedPayloadDate } from "@plane/utils";
import { handleTriggerKeyDown } from "@/components/common/trigger-guard";
import { useUserProfile } from "@/hooks/store/user";
import { usePlatformOS } from "@/hooks/use-platform-os";
import type { TProjectMilestonePayload } from "@/services/project/project-milestone.service";
import { MilestoneStatusDropdown } from "./milestone-status-dropdown";

type Props = {
  milestone: IProjectMilestone;
  canEdit: boolean;
  onEdit: (milestone: IProjectMilestone) => void;
  onDelete: (milestone: IProjectMilestone) => void;
  onInlineUpdate: (milestoneId: string, payload: Partial<TProjectMilestonePayload>) => Promise<void>;
};

const stopPropagation = (e: SyntheticEvent) => {
  e.stopPropagation();
};

export const MilestoneCardItem = observer(function MilestoneCardItem({
  milestone,
  canEdit,
  onEdit,
  onDelete,
  onInlineUpdate,
}: Props) {
  const { t } = useTranslation();
  const { data: userProfile } = useUserProfile();
  const { isMobile } = usePlatformOS();

  const totalIssues = milestone.total_issues ?? 0;
  const completedIssues = milestone.completed_issues ?? 0;
  const progressValue = totalIssues > 0 ? (completedIssues / totalIssues) * 100 : 0;

  const issueCount =
    totalIssues === 0 || totalIssues === completedIssues
      ? translate("web.runtime.items_count", { count: totalIssues })
      : translate("web.runtime.module_work_item_progress", {
          completed: completedIssues,
          total: totalIssues,
        });

  return (
    <div className="relative" data-prevent-progress>
      <div className="group/milestone-card relative flex w-full min-w-0 flex-col rounded-xl border border-subtle bg-layer-1 p-1 shadow-none transition-colors hover:bg-layer-1-hover">
        {/* Top banner matching ModuleCardItem */}
        <div className="relative flex h-[108px] shrink-0 flex-col justify-between overflow-hidden rounded-lg bg-layer-2 p-3">
          <span className="grid size-9 place-items-center rounded-md bg-layer-1">
            <span
              className="grid size-8 place-items-center rounded-md"
              style={{
                backgroundColor: `color-mix(in srgb, ${milestone.color || "#f59e0b"} 18%, transparent)`,
                color: milestone.color || "#f59e0b",
              }}
            >
              <Flag className="size-4" />
            </span>
          </span>
          <div className="flex items-center gap-3">
            <LinearProgress
              value={progressValue}
              size="md"
              variant="brand"
              showValue={false}
              aria-label={t("web.milestones.title")}
            />
            <span className="shrink-0 text-12 text-tertiary tabular-nums">{Math.round(progressValue)}%</span>
          </div>
        </div>

        {/* Title + hover quick actions */}
        <div>
          <div className="flex items-start justify-between gap-2 px-2 pt-1.5">
            <Tooltip label={milestone.name} layout="stacked" disabled={isMobile}>
              <span className="min-w-0 flex-1 truncate text-14 font-medium text-primary">{milestone.name}</span>
            </Tooltip>

            {canEdit && (
              <div
                className="absolute top-4 right-4 z-10 flex shrink-0 items-center gap-1.5 rounded-md bg-layer-2/80 opacity-0 transition-opacity group-focus-within/milestone-card:opacity-100 group-hover/milestone-card:opacity-100 [@media(hover:none)]:opacity-100"
                role="presentation"
                onClick={stopPropagation}
                onKeyDown={handleTriggerKeyDown}
              >
                <Menu>
                  <MenuTrigger
                    render={
                      <button
                        type="button"
                        aria-label={t("common.options")}
                        className="grid size-6 place-items-center rounded-sm text-tertiary hover:bg-layer-1 hover:text-primary"
                      >
                        <MoreHorizontalOutline className="size-4" />
                      </button>
                    }
                  />
                  <ActionMenuContent side="bottom" align="end">
                    <MenuItem
                      icon={<Icon icon={EditOutline} />}
                      label={t("web.milestones.edit")}
                      onClick={() => onEdit(milestone)}
                    />
                    <MenuItem
                      icon={<Icon icon={DeleteOutline} />}
                      label={t("web.milestones.delete")}
                      onClick={() => onDelete(milestone)}
                    />
                  </ActionMenuContent>
                </Menu>
              </div>
            )}
          </div>
        </div>

        {/* Bottom meta & inline property pills matching ModuleCardItem */}
        <div className="flex min-w-0 flex-col gap-1 px-2 pb-1.5">
          <div className="flex min-w-0 items-center justify-between gap-2 py-1">
            <div className="flex items-center gap-1.5 text-secondary">
              <WorkItemsOutline className="h-4 w-4 text-tertiary" />
              <span className="text-11 text-tertiary">{issueCount}</span>
            </div>
          </div>

          <div
            className="flex min-w-0 flex-wrap items-center gap-1"
            role="presentation"
            onClick={stopPropagation}
            onKeyDown={handleTriggerKeyDown}
          >
            <div className="flex min-w-0 items-center py-0.5">
              <DateSelect
                variant="pill-sm"
                className={`min-w-0 ${!canEdit ? "cursor-not-allowed" : "cursor-pointer"}`}
                value={getDate(milestone.target_date) ?? null}
                onChange={(date) => {
                  void onInlineUpdate(milestone.id, {
                    target_date: date ? renderFormattedPayloadDate(date) : null,
                  });
                }}
                placeholder={t("web.milestones.target_date")}
                weekStartsOn={userProfile?.start_of_the_week}
                disabled={!canEdit}
                clearable
                icon={<CalendarOutline aria-hidden="true" />}
              />
            </div>
            <MilestoneStatusDropdown
              value={milestone.status}
              disabled={!canEdit}
              onChange={(status: TProjectMilestoneStatus) => {
                void onInlineUpdate(milestone.id, { status });
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
});
