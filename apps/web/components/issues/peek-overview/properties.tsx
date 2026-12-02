/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { IssueCustomProperties } from "@/components/issues/custom-properties";
// i18n
import { useTranslation } from "@plane/i18n";
// ui icons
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
import { SidebarPropertyListItem } from "@/components/common/layout/sidebar/property-list-item";
import { IssueMilestoneToggle } from "@/components/issues/milestone-toggle";
import { MilestoneSelect } from "@/components/issues/milestone-select";
import { Flag } from "lucide-react";
// helpers
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useMember } from "@/hooks/store/use-member";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserProfile } from "@/hooks/store/user";
// plane web components
import { IssueParentSelectRoot } from "@/components/issues/parent-select-root";
import type { TIssueOperations } from "../issue-detail";
import { IssueCycleSelect } from "../issue-detail/cycle-select";
import { IssueLabel } from "../issue-detail/label";
import { IssueModuleSelect } from "../issue-detail/module-select";

interface IPeekOverviewProperties {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
  embedIssue?: boolean;
  issueOperations: TIssueOperations;
}

function CreatedByProperty({ id, displayName, embedIssue }: { id: string; displayName?: string; embedIssue: boolean }) {
  const { t } = useTranslation();
  const isIntakeCreator = displayName?.includes("-intake");
  return (
    <SidebarPropertyListItem
      variant="detail"
      icon={UserOutline}
      label={t("common.created_by")}
      childrenClassName="min-h-7.5 gap-2 px-[calc(var(--field-inset-md)+1px)]"
    >
      <ButtonAvatars showTooltip userIds={isIntakeCreator ? null : id} />
      <span
        className={cn(
          "grow leading-5 text-secondary",
          embedIssue ? "min-w-0 text-13 break-words" : "truncate text-body-xs-medium"
        )}
      >
        {isIntakeCreator ? "Plane" : displayName}
      </span>
    </SidebarPropertyListItem>
  );
}

function EstimateProperty({
  workspaceSlug,
  projectId,
  issueId,
  disabled,
  issueOperations,
  estimatePoint,
  variant,
}: {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
  issueOperations: TIssueOperations;
  estimatePoint: string | null | undefined;
  variant: "detail" | "default";
}) {
  const { t } = useTranslation();
  return (
    <SidebarPropertyListItem variant={variant} icon={EstimateOutline} label={t("common.estimate")}>
      <EstimateSelect
        value={estimatePoint ?? undefined}
        onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { estimate_point: val })}
        projectId={projectId}
        disabled={disabled}
        variant="select-ghost-md"
        placeholder={t("common.none")}
        tooltip
      />
    </SidebarPropertyListItem>
  );
}

export const PeekOverviewProperties = observer(function PeekOverviewProperties(props: IPeekOverviewProperties) {
  const { workspaceSlug, projectId, issueId, issueOperations, disabled, embedIssue = false } = props;
  const { t } = useTranslation();
  const propertyVariant = "detail";
  // store hooks
  const { getProjectById } = useProject();
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { getStateById } = useProjectState();
  const { getUserDetails } = useMember();
  const { data: userProfile } = useUserProfile();
  // derived values
  const issue = getIssueById(issueId);
  if (!issue) return <></>;
  const createdByDetails = getUserDetails(issue.created_by);
  const projectDetails = getProjectById(issue.project_id);
  const isEstimateEnabled = projectDetails?.estimate;
  const stateDetails = getStateById(issue.state_id);

  const minDate = getDate(issue.start_date);

  const maxDate = getDate(issue.target_date);

  return (
    <div>
      <h6 className={embedIssue ? "text-body-sm-medium" : "text-body-xs-medium"}>{t("common.properties")}</h6>
      <div className={`mt-3 w-full space-y-3 ${disabled ? "opacity-60" : ""}`}>
        <SidebarPropertyListItem variant={propertyVariant} icon={StateOutline} label={t("common.state")}>
          <StateSelect
            issueTypeId={issue.type_id}
            testId="work-item-state-select"
            value={issue.state_id}
            onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { state_id: val })}
            projectId={projectId}
            disabled={disabled}
            variant="select-ghost-md"
            tooltip
          />
        </SidebarPropertyListItem>

        <SidebarPropertyListItem variant={propertyVariant} icon={MembersOutline} label={t("common.assignees")}>
          <MemberSelect
            testId="work-item-assignee-select"
            value={issue.assignee_ids ?? []}
            onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { assignee_ids: val })}
            disabled={disabled}
            projectId={projectId}
            placeholder={t("issue.add.assignee")}
            multiple
            variant="select-ghost-md"
            showLabel={(issue.assignee_ids?.length ?? 0) <= 1}
            tooltip={{ heading: t("common.assignees") }}
          />
        </SidebarPropertyListItem>

        <SidebarPropertyListItem variant={propertyVariant} icon={PriorityOutline} label={t("common.priority")}>
          <PrioritySelect
            testId="work-item-priority-select"
            value={issue.priority}
            onChange={(val) => issueOperations.update(workspaceSlug, projectId, issueId, { priority: val })}
            disabled={disabled}
            variant="select-ghost-md"
            tooltip
          />
        </SidebarPropertyListItem>

        {createdByDetails && (
          <CreatedByProperty
            id={createdByDetails.id}
            displayName={createdByDetails.display_name}
            embedIssue={embedIssue}
          />
        )}

        <SidebarPropertyListItem
          variant={propertyVariant}
          icon={StartDateOutline}
          label={t("common.order_by.start_date")}
        >
          <DateSelect
            testId="work-item-start-date-select"
            value={getDate(issue.start_date) ?? null}
            onChange={(val) =>
              issueOperations.update(workspaceSlug, projectId, issueId, {
                start_date: val ? renderFormattedPayloadDate(val) : null,
              })
            }
            placeholder={t("issue.add.start_date")}
            maxDate={maxDate ?? undefined}
            disabled={disabled}
            clearable
            weekStartsOn={userProfile?.start_of_the_week}
            variant="select-ghost-md"
            showTooltip
            tooltipHeading={t("common.order_by.start_date")}
          />
        </SidebarPropertyListItem>

        <SidebarPropertyListItem variant={propertyVariant} icon={DueDateOutline} label={t("common.order_by.due_date")}>
          <div className="flex w-full items-center gap-2">
            <DateSelect
              testId="work-item-due-date-select"
              value={getDate(issue.target_date) ?? null}
              onChange={(val) =>
                issueOperations.update(workspaceSlug, projectId, issueId, {
                  target_date: val ? renderFormattedPayloadDate(val) : null,
                })
              }
              placeholder={t("issue.add.due_date")}
              minDate={minDate ?? undefined}
              disabled={disabled}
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

        {isEstimateEnabled && (
          <EstimateProperty
            workspaceSlug={workspaceSlug}
            projectId={projectId}
            issueId={issueId}
            disabled={disabled}
            issueOperations={issueOperations}
            estimatePoint={issue.estimate_point}
            variant={propertyVariant}
          />
        )}

        {projectDetails?.module_view && (
          <SidebarPropertyListItem variant={propertyVariant} icon={ModuleOutline} label={t("common.modules")}>
            <IssueModuleSelect
              className="w-full grow"
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              issueOperations={issueOperations}
              disabled={disabled}
            />
          </SidebarPropertyListItem>
        )}

        {projectDetails?.cycle_view && (
          <SidebarPropertyListItem
            variant={propertyVariant}
            icon={CyclesOutline}
            label={t("common.cycle")}
            appendElement={null}
          >
            <IssueCycleSelect
              className="h-7.5 w-full grow"
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              issueId={issueId}
              issueOperations={issueOperations}
              disabled={disabled}
            />
          </SidebarPropertyListItem>
        )}

        <SidebarPropertyListItem variant={propertyVariant} icon={ParentOutline} label={t("common.parent")}>
          <IssueParentSelectRoot
            className="h-7.5 w-full grow"
            disabled={disabled}
            issueId={issueId}
            issueOperations={issueOperations}
            projectId={projectId}
            workspaceSlug={workspaceSlug}
          />
        </SidebarPropertyListItem>

        <SidebarPropertyListItem variant={propertyVariant} icon={LabelsOutline} label={t("common.labels")}>
          <IssueLabel workspaceSlug={workspaceSlug} projectId={projectId} issueId={issueId} disabled={disabled} />
        </SidebarPropertyListItem>
        <SidebarPropertyListItem variant={propertyVariant} icon={DiamondOutline} label={t("issue_milestone.label")}>
          <IssueMilestoneToggle
            variant="pill"
            isMilestone={Boolean(issue.is_milestone)}
            disabled={disabled}
            onToggle={() => {
              void issueOperations.update(workspaceSlug, projectId, issueId, {
                is_milestone: !issue.is_milestone,
              });
            }}
          />
        </SidebarPropertyListItem>
        {projectDetails?.milestone_view && (
          <SidebarPropertyListItem variant={propertyVariant} icon={Flag} label={t("web.milestones.singular")}>
            <MilestoneSelect
              workspaceSlug={workspaceSlug}
              projectId={projectId}
              value={issue.milestone_id}
              disabled={disabled}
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
          disabled={disabled}
        />
      </div>
    </div>
  );
});
