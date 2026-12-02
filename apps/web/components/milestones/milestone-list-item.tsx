/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { observer } from "mobx-react";
import { Flag } from "lucide-react";
import { CircularProgress } from "@makeplane/propel/components/circular-progress";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import {
  CalendarOutline,
  DeleteOutline,
  EditOutline,
  MoreHorizontalOutline,
  TickOutline,
} from "@makeplane/propel/icons";
import { ActionMenuContent } from "@plane/blocks/common";
import { DateSelect } from "@plane/blocks/property-select";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone, TProjectMilestoneStatus } from "@plane/types";
import { getDate, renderFormattedPayloadDate } from "@plane/utils";
import { ListItem } from "@/components/core/list";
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

export const MilestoneListItem = observer(function MilestoneListItem({
  milestone,
  canEdit,
  onEdit,
  onDelete,
  onInlineUpdate,
}: Props) {
  const parentRef = useRef<HTMLDivElement | null>(null);
  const { t } = useTranslation();
  const { data: userProfile } = useUserProfile();
  const { isMobile } = usePlatformOS();

  const totalIssues = milestone.total_issues ?? 0;
  const completedIssues = milestone.completed_issues ?? 0;
  const completionPercentage = totalIssues > 0 ? (completedIssues / totalIssues) * 100 : 0;
  const progress = Number.isNaN(completionPercentage) ? 0 : Math.floor(completionPercentage);
  const isCompletedStatus = milestone.status === "completed";

  const quickActions = canEdit ? (
    <Menu>
      <MenuTrigger
        render={
          <button
            type="button"
            aria-label={t("common.options")}
            className="grid size-6 place-items-center rounded-sm text-tertiary hover:bg-layer-2 hover:text-primary"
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
  ) : null;

  return (
    <ListItem
      disableLink
      itemClassName="lg:min-w-0 lg:flex-1"
      titleClassName="lg:whitespace-normal lg:break-words"
      leftElementClassName="gap-2.5 lg:overflow-visible"
      actionItemContainerClassName="gap-2 lg:gap-3"
      title={milestone.name}
      itemLink=""
      prependTitleElement={
        <span className="flex shrink-0 items-center gap-2.5">
          <span
            className="grid size-6 shrink-0 place-items-center rounded-md"
            style={{
              backgroundColor: `color-mix(in srgb, ${milestone.color || "#f59e0b"} 18%, transparent)`,
              color: milestone.color || "#f59e0b",
            }}
          >
            <Flag className="size-3.5" />
          </span>
          <div className="relative size-[30px] shrink-0">
            <div className="absolute inset-0 flex scale-150 items-center justify-center">
              <CircularProgress
                value={progress}
                size="md"
                variant={progress === 100 ? "success" : "brand"}
                aria-label={t("web.milestones.title")}
              />
            </div>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              {isCompletedStatus ? (
                progress === 100 ? (
                  <TickOutline className="h-3 w-3 stroke-[2] text-accent-primary" />
                ) : (
                  <span className="text-13 text-accent-primary">!</span>
                )
              ) : progress === 100 ? (
                <TickOutline className="h-3 w-3 stroke-[2] text-accent-primary" />
              ) : (
                <span className="text-9 text-tertiary">{`${progress}%`}</span>
              )}
            </div>
          </div>
        </span>
      }
      actionableItems={
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex h-7 w-auto shrink-0 items-center">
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
          <div className="flex h-7 w-auto shrink-0 items-center">
            <MilestoneStatusDropdown
              value={milestone.status}
              disabled={!canEdit}
              onChange={(status: TProjectMilestoneStatus) => {
                void onInlineUpdate(milestone.id, { status });
              }}
            />
          </div>
          {quickActions && <div className="hidden h-7 items-center md:flex">{quickActions}</div>}
        </div>
      }
      quickActionElement={quickActions ? <div className="block md:hidden">{quickActions}</div> : undefined}
      isMobile={isMobile}
      parentRef={parentRef}
    />
  );
});
