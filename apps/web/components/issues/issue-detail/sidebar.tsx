/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { IssueCustomProperties } from "@/components/issues/custom-properties";
// i18n
import { useTranslation } from "@plane/i18n";
// ui
import {
  CyclesOutline,
  DiamondOutline,
  DueDateOutline,
  EstimateOutline,
  LabelsOutline,
  MembersOutline,
  ModuleOutline,
  ParentOutline,
  PriorityOutline,
  StartDateOutline,
  StateOutline,
  UserOutline,
} from "@makeplane/propel/icons";
import { DateSelect } from "@plane/blocks/property-select";
import { cn, getDate, renderFormattedPayloadDate, shouldHighlightIssueDueDate } from "@plane/utils";
// components
import { EstimateSelect } from "@/components/dropdowns/estimate/estimate-select";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
import { MemberSelect } from "@/components/dropdowns/member/member-select";
import { PrioritySelect } from "@/components/dropdowns/priority/priority-select";
import { StateSelect } from "@/components/dropdowns/state/state-select";
import { IssueMilestoneToggle } from "@/components/issues/milestone-toggle";
import { MilestoneSelect } from "@/components/issues/milestone-select";
import { Flag } from "lucide-react";
// hooks
import { useProjectEstimates } from "@/hooks/store/estimates";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserProfile } from "@/hooks/store/user";
// components
import { IssueParentSelectRoot } from "@/components/issues/parent-select-root";
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { IssueCycleSelect } from "./cycle-select";
import { IssueLabel } from "./label";
import { IssueModuleSelect } from "./module-select";
import type { TIssueOperations } from "./root";

const toDateValue = (value: string | Date | null | undefined) => getDate(value) ?? null;

const deriveBoundaryDate = (value: string | Date | null | undefined): Date | undefined => {
  const date = value ? getDate(value) : undefined;
  date?.setDate(date.getDate());
  return date;
};

const toPayloadDate = (value: Date | null) => (value ? renderFormattedPayloadDate(value) : null);

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  isEditable: boolean;
};

export const IssueDetailsSidebar = observer(function IssueDetailsSidebar(props: Props) {
  const { t } = useTranslation();
  const { workspaceSlug, projectId, issueId, issueOperations, isEditable } = props;
  // store hooks
  const { getProjectById } = useProject();
  const { areEstimateEnabledByProjectId } = useProjectEstimates();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getUserDetails } = useMember();
  const { getStateById } = useProjectState();
  const { data: userProfile } = useUserProfile();
  const issue = getIssueById(issueId);
  if (!issue) return <></>;

  const createdByDetails = getUserDetails(issue.created_by);

  // derived values
  const projectDetails = getProjectById(issue.project_id);
  const stateDetails = getStateById(issue.state_id);

  const minDate = deriveBoundaryDate(issue.start_date);
  const maxDate = deriveBoundaryDate(issue.target_date);

  return (
    <>
      <div className="flex h-full w-full flex-col items-center divide-y-2 divide-subtle-1 overflow-hidden">
        <div className="h-full w-full overflow-y-auto px-6">
          <h5 className="mt-5 text-body-xs-medium">{t("common.properties")}</h5>
          <div className={cn("mt-4 mb-2 space-y-2.5 truncate", { "opacity-60": !isEditable })}>
            <SidebarPropertyListItem icon={StateOutline} label={t("common.state")}>
              <StateSelect
                issueTypeId={issue.type_id}
                testId="work-item-state-select"
                value={issue?.state_id}
                onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { state_id: val })}
                projectId={projectId}
                disabled={!isEditable}
                variant="select-ghost-md"
                tooltip
              />
            </SidebarPropertyListItem>

            <SidebarPropertyListItem icon={MembersOutline} label={t("common.assignees")}>
              <MemberSelect
                testId="work-item-assignee-select"
                value={issue?.assignee_ids ?? []}
                onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { assignee_ids: val })}
                disabled={!isEditable}
                projectId={projectId}
                placeholder={t("issue.add.assignee")}
                multiple
                variant="select-ghost-md"
                showLabel={(issue?.assignee_ids?.length ?? 0) <= 1}
                tooltip={{ heading: t("common.assignees") }}
              />
            </SidebarPropertyListItem>

            <SidebarPropertyListItem icon={PriorityOutline} label={t("common.priority")}>
              <PrioritySelect
                testId="work-item-priority-select"
                value={issue?.priority}
                onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { priority: val })}
                disabled={!isEditable}
                variant="select-ghost-md"
                tooltip
              />
            </SidebarPropertyListItem>

            {createdByDetails && (
              <SidebarPropertyListItem icon={UserOutline} label={t("common.created_by")}>
                <div className="flex min-h-7.5 min-w-0 items-center gap-2 px-[calc(var(--field-inset-md)+1px)]">
                  <ButtonAvatars showTooltip userIds={createdByDetails.id} />
                  <span className="grow truncate text-body-xs-regular leading-5">{createdByDetails?.display_name}</span>
                </div>
              </SidebarPropertyListItem>
            )}

            <SidebarPropertyListItem icon={StartDateOutline} label={t("common.order_by.start_date")}>
              <DateSelect
                testId="work-item-start-date-select"
                placeholder={t("issue.add.start_date")}
                value={toDateValue(issue.start_date)}
                onChange={(val) =>
                  issueOperations.update(workspaceSlug, projectId, issueId, {
                    start_date: toPayloadDate(val),
                  })
                }
                maxDate={maxDate}
                disabled={!isEditable}
                clearable
                weekStartsOn={userProfile?.start_of_the_week}
                variant="select-ghost-md"
                showTooltip
                tooltipHeading={t("common.order_by.start_date")}
              />
            </SidebarPropertyListItem>

            <SidebarPropertyListItem icon={DueDateOutline} label={t("common.order_by.due_date")}>
              <div className="flex w-full items-center gap-2">
                <DateSelect
                  testId="work-item-due-date-select"
                  placeholder={t("issue.add.due_date")}
                  value={toDateValue(issue.target_date)}
                  onChange={(val) =>
                    issueOperations.update(workspaceSlug, projectId, issueId, {
                      target_date: toPayloadDate(val),
                    })
                  }
                  minDate={minDate}
                  disabled={!isEditable}
                  clearable
                  className={cn({
                    "text-danger-primary": shouldHighlightIssueDueDate(issue.target_date, stateDetails?.group),
                  })}
                  weekStartsOn={userProfile?.start_of_the_week}
                  variant="select-ghost-md"
                  showTooltip
                  tooltipHeading={t("common.order_by.due_date")}
                />
              </div>
            </SidebarPropertyListItem>

            {projectId && areEstimateEnabledByProjectId(projectId) && (
              <SidebarPropertyListItem icon={EstimateOutline} label={t("common.estimate")}>
                <EstimateSelect
                  value={issue?.estimate_point ?? undefined}
                  onChange={(val: string | null) =>
                    issueOperations.update(workspaceSlug, projectId, issueId, { estimate_point: val })
                  }
                  projectId={projectId}
                  disabled={!isEditable}
                  variant="select-ghost-md"
                  placeholder={t("common.none")}
                  tooltip
                />
              </SidebarPropertyListItem>
            )}

            {projectDetails?.module_view && (
              <SidebarPropertyListItem icon={ModuleOutline} label={t("common.modules")}>
                <IssueModuleSelect
                  className="w-full grow"
                  workspaceSlug={workspaceSlug}
                  projectId={projectId}
                  issueId={issueId}
                  issueOperations={issueOperations}
                  disabled={!isEditable}
                />
              </SidebarPropertyListItem>
            )}

            {projectDetails?.cycle_view && (
              <SidebarPropertyListItem icon={CyclesOutline} label={t("common.cycle")} appendElement={null}>
                <IssueCycleSelect
                  className="h-7.5 w-full grow"
                  workspaceSlug={workspaceSlug}
                  projectId={projectId}
                  issueId={issueId}
                  issueOperations={issueOperations}
                  disabled={!isEditable}
                />
              </SidebarPropertyListItem>
            )}

            <SidebarPropertyListItem icon={ParentOutline} label={t("common.parent")}>
              <IssueParentSelectRoot
                className="h-7.5 w-full grow"
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                issueId={issueId}
                issueOperations={issueOperations}
                disabled={!isEditable}
              />
            </SidebarPropertyListItem>

            <SidebarPropertyListItem icon={LabelsOutline} label={t("common.labels")}>
              <IssueLabel
                workspaceSlug={workspaceSlug}
                projectId={projectId}
                issueId={issueId}
                disabled={!isEditable}
              />
            </SidebarPropertyListItem>
            <SidebarPropertyListItem icon={DiamondOutline} label={t("issue_milestone.label")}>
              <IssueMilestoneToggle
                variant="pill"
                isMilestone={Boolean(issue?.is_milestone)}
                disabled={!isEditable}
                onToggle={() => {
                  void issueOperations.update(workspaceSlug, projectId, issueId, {
                    is_milestone: !issue?.is_milestone,
                  });
                }}
              />
            </SidebarPropertyListItem>
            {projectDetails?.milestone_view && (
              <SidebarPropertyListItem icon={Flag} label={t("web.milestones.singular")}>
                <MilestoneSelect
                  workspaceSlug={workspaceSlug}
                  projectId={projectId}
                  value={issue?.milestone_id}
                  disabled={!isEditable}
                  onChange={(milestoneId) => {
                    void issueOperations.update(workspaceSlug, projectId, issueId, {
                      milestone_id: milestoneId,
                    });
                  }}
                />
              </SidebarPropertyListItem>
            )}
            <IssueCustomProperties
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              disabled={!isEditable}
            />
          </div>
        </div>
      </div>
    </>
  );
});
