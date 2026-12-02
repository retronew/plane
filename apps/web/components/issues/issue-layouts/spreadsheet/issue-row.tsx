/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { Dispatch, MouseEvent, MutableRefObject, SetStateAction } from "react";
import { useRef, useState } from "react";
import { observer } from "mobx-react";
import { useParams } from "next/navigation";
import { ChevronRightOutline, MoreHorizontalOutline } from "@makeplane/propel/icons";
import { SPREADSHEET_SELECT_GROUP } from "@plane/constants";
// plane helpers
import { useOutsideClickDetector } from "@plane/hooks";
// types
import { Tooltip } from "@makeplane/propel/components/tooltip";
import type { IIssueDisplayProperties, TIssue } from "@plane/types";
// ui
import { ControlLink, Row } from "@plane/blocks/layout";
import { cn, generateWorkItemLink } from "@plane/utils";
// components
import { MultipleSelectEntityAction } from "@/components/core/multiple-select";
import RenderIfVisible from "@/components/core/render-if-visible-HOC";
import { WorkItemTypeIcon } from "@/components/issues/work-item-type-icon";
import {
  ISSUE_MILESTONE_ROW_CLASS,
  ISSUE_MILESTONE_SPREADSHEET_ROW_CLASS,
  IssueMilestoneToggle,
} from "@/components/issues/milestone-toggle";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssues } from "@/hooks/store/use-issues";
import { useProject } from "@/hooks/store/use-project";
import useIssuePeekOverviewRedirection from "@/hooks/use-issue-peek-overview-redirection";
import type { TSelectionHelper } from "@/hooks/use-multiple-select";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local components
import type { TRenderQuickActions } from "../list/list-view-types";
import { useIssueRowExpansion } from "../row-expansion";
import { isIssueNew } from "../utils";
import { IssueColumn } from "./issue-column";
import { translate } from "@plane/i18n";

interface Props {
  displayProperties: IIssueDisplayProperties;
  isEstimateEnabled: boolean;
  quickActions: TRenderQuickActions;
  canEditProperties: (projectId: string | undefined) => boolean;
  updateIssue: ((projectId: string | null, issueId: string, data: Partial<TIssue>) => Promise<void>) | undefined;
  portalElement: React.MutableRefObject<HTMLDivElement | null>;
  nestingLevel: number;
  issueId: string;
  isScrolled: MutableRefObject<boolean>;
  containerRef: MutableRefObject<HTMLTableElement | null>;
  spreadsheetColumnsList: (keyof IIssueDisplayProperties)[];
  spacingLeft?: number;
  selectionHelpers: TSelectionHelper;
  shouldRenderByDefault?: boolean;
  virtualized?: boolean;
}

export const SpreadsheetIssueRow = observer(function SpreadsheetIssueRow(props: Props) {
  const {
    displayProperties,
    issueId,
    isEstimateEnabled,
    nestingLevel,
    portalElement,
    updateIssue,
    quickActions,
    canEditProperties,
    isScrolled,
    containerRef,
    spreadsheetColumnsList,
    spacingLeft = 6,
    selectionHelpers,
    shouldRenderByDefault,
    virtualized = false,
  } = props;
  // states
  const [isExpanded, setExpanded] = useIssueRowExpansion(issueId);
  // store hooks
  const { subIssues: subIssuesStore } = useIssueDetail();
  const { issueMap } = useIssues();

  // derived values
  const issue = issueMap[issueId];
  const subIssues = subIssuesStore.subIssuesByIssueId(issueId);
  const isIssueSelected = selectionHelpers.getIsEntitySelected(issueId);
  const isIssueActive = selectionHelpers.getIsEntityActive(issueId);

  if (!issue) return null;

  return (
    <>
      {/* first column/ issue name and key column */}
      <RenderIfVisible
        as="tr"
        aria-label={issue.name}
        forceRender={virtualized}
        renderVisibleBeforePaint
        root={containerRef}
        placeholderChildren={
          <td
            aria-label={translate("common.loading")}
            colSpan={100}
            className="border-b border-subtle"
            style={{ height: "2.75rem" }}
          />
        }
        classNames={cn(
          "bg-surface-1 transition-[background-color]",
          (issue.is_milestone || issue.milestone_id) && !isIssueSelected && ISSUE_MILESTONE_SPREADSHEET_ROW_CLASS,
          {
            "group selected-issue-row": isIssueSelected,
            "outline outline-1 -outline-offset-1 outline-strong": isIssueActive,
          }
        )}
        verticalOffset={100}
        shouldRecordHeights={false}
        defaultValue={shouldRenderByDefault || isIssueNew(issue)}
      >
        <IssueRowDetails
          issueId={issueId}
          displayProperties={displayProperties}
          quickActions={quickActions}
          canEditProperties={canEditProperties}
          nestingLevel={nestingLevel}
          spacingLeft={spacingLeft}
          isEstimateEnabled={isEstimateEnabled}
          updateIssue={updateIssue}
          portalElement={portalElement}
          isScrolled={isScrolled}
          isExpanded={isExpanded}
          setExpanded={setExpanded}
          spreadsheetColumnsList={spreadsheetColumnsList}
          selectionHelpers={selectionHelpers}
        />
      </RenderIfVisible>

      {isExpanded &&
        subIssues?.map((subIssueId: string) => (
          <SpreadsheetIssueRow
            key={subIssueId}
            issueId={subIssueId}
            displayProperties={displayProperties}
            quickActions={quickActions}
            canEditProperties={canEditProperties}
            nestingLevel={nestingLevel + 1}
            spacingLeft={spacingLeft + 12}
            isEstimateEnabled={isEstimateEnabled}
            updateIssue={updateIssue}
            portalElement={portalElement}
            isScrolled={isScrolled}
            containerRef={containerRef}
            spreadsheetColumnsList={spreadsheetColumnsList}
            selectionHelpers={selectionHelpers}
            shouldRenderByDefault={isExpanded}
            virtualized={virtualized}
          />
        ))}
    </>
  );
});

interface IssueRowDetailsProps {
  displayProperties: IIssueDisplayProperties;
  isEstimateEnabled: boolean;
  quickActions: TRenderQuickActions;
  canEditProperties: (projectId: string | undefined) => boolean;
  updateIssue: ((projectId: string | null, issueId: string, data: Partial<TIssue>) => Promise<void>) | undefined;
  portalElement: React.MutableRefObject<HTMLDivElement | null>;
  nestingLevel: number;
  issueId: string;
  isScrolled: MutableRefObject<boolean>;
  isExpanded: boolean;
  setExpanded: Dispatch<SetStateAction<boolean>>;
  spreadsheetColumnsList: (keyof IIssueDisplayProperties)[];
  spacingLeft?: number;
  selectionHelpers: TSelectionHelper;
}

function IssueIdentifierCell({
  visible,
  projectId,
  projectIdentifier,
  sequenceId,
}: {
  visible: boolean;
  projectId: string | null | undefined;
  projectIdentifier: string | undefined;
  sequenceId: number | undefined;
}) {
  if (!visible) return null;
  return (
    <div className="flex h-full shrink-0 items-center">
      {projectId && (
        <Tooltip label={`${projectIdentifier}-${sequenceId}`} align="start">
          <span
            data-spreadsheet-identifier
            className="block max-w-[20ch] shrink-0 truncate text-left text-caption-md-medium! text-tertiary! tabular-nums"
          >
            {projectIdentifier}-{sequenceId}
          </span>
        </Tooltip>
      )}
    </div>
  );
}

function IssueSelectionCell({
  projectId,
  issueProjectId,
  canSelect,
  isSelected,
  issueId,
  selectionHelpers,
}: {
  projectId: string | undefined;
  issueProjectId: string | null | undefined;
  canSelect: boolean;
  isSelected: boolean;
  issueId: string;
  selectionHelpers: TSelectionHelper;
}) {
  if (!projectId || !canSelect) return null;
  return (
    <Tooltip
      label={translate("web.only_work_items_within_the_current_project_can_be_selected")}
      layout="stacked"
      disabled={issueProjectId === projectId}
    >
      <div className="absolute left-1 mr-1 grid w-3.5 flex-shrink-0 place-items-center">
        <MultipleSelectEntityAction
          className={cn(
            "pointer-events-none opacity-0 transition-opacity group-hover/list-block:pointer-events-auto group-hover/list-block:opacity-100",
            {
              "pointer-events-auto opacity-100": isSelected,
            }
          )}
          groupId={SPREADSHEET_SELECT_GROUP}
          id={issueId}
          selectionHelpers={selectionHelpers}
          disabled={issueProjectId !== projectId}
        />
      </div>
    </Tooltip>
  );
}

function SubIssuesChevron({
  count,
  isExpanded,
  onToggle,
}: {
  count: number;
  isExpanded: boolean;
  onToggle: (e: MouseEvent<HTMLButtonElement>) => void;
}) {
  if (count <= 0) return null;
  return (
    <button
      type="button"
      className="grid size-4 place-items-center rounded-xs text-placeholder hover:text-tertiary"
      onClick={onToggle}
    >
      <ChevronRightOutline
        className={cn("size-4", {
          "rotate-90": isExpanded,
        })}
      />
    </button>
  );
}

const IssueRowDetails = observer(function IssueRowDetails(props: IssueRowDetailsProps) {
  const {
    displayProperties,
    issueId,
    isEstimateEnabled,
    nestingLevel,
    portalElement,
    updateIssue,
    quickActions,
    canEditProperties,
    isScrolled,
    isExpanded,
    setExpanded,
    spreadsheetColumnsList,
    spacingLeft = 6,
    selectionHelpers,
  } = props;
  // states
  const [isMenuActive, setIsMenuActive] = useState(false);
  // refs
  const cellRef = useRef(null);
  const menuActionRef = useRef<HTMLButtonElement | null>(null);
  // router
  const { workspaceSlug, projectId } = useParams();
  // hooks
  const { getProjectIdentifierById } = useProject();
  const { getIsIssuePeeked, peekIssue } = useIssueDetail();
  const { handleRedirection } = useIssuePeekOverviewRedirection();
  const { isMobile } = usePlatformOS();

  // handlers
  const handleIssuePeekOverview = (issue: TIssue) =>
    handleRedirection(workspaceSlug?.toString(), issue, isMobile, nestingLevel);

  const { subIssues: subIssuesStore, issue } = useIssueDetail();

  const issueDetail = issue.getIssueById(issueId);

  const subIssueIndentation = `${spacingLeft}px`;

  useOutsideClickDetector(menuActionRef, () => setIsMenuActive(false));

  const customActionButton = (
    // The quick-action menu grafts its trigger behaviour (and accessible name) onto this element via
    // MenuTrigger render, so it has to be a real button.
    <button
      type="button"
      ref={menuActionRef}
      className={`flex h-full w-full cursor-pointer items-center rounded-sm p-1 text-placeholder hover:bg-layer-1 ${
        isMenuActive ? "bg-layer-1 text-primary" : "text-secondary"
      }`}
      onClick={() => setIsMenuActive(!isMenuActive)}
    >
      <MoreHorizontalOutline className="h-3.5 w-3.5" />
    </button>
  );
  if (!issueDetail) return null;

  const handleToggleExpand = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (nestingLevel >= 3) {
      handleIssuePeekOverview(issueDetail);
    } else {
      setExpanded((prevState) => {
        if (!prevState && workspaceSlug && issueDetail && issueDetail.project_id)
          subIssuesStore.fetchSubIssues(workspaceSlug.toString(), issueDetail.project_id, issueDetail.id);
        return !prevState;
      });
    }
  };

  const disableUserActions = !canEditProperties(issueDetail.project_id ?? undefined);
  const subIssuesCount = issueDetail?.sub_issues_count ?? 0;
  const isIssueSelected = selectionHelpers.getIsEntitySelected(issueDetail.id);
  const projectIdentifier = getProjectIdentifierById(issueDetail.project_id);

  const canSelectIssues = !disableUserActions && !selectionHelpers.isSelectionDisabled;

  const workItemLink = generateWorkItemLink({
    workspaceSlug: workspaceSlug?.toString(),
    projectId: issueDetail?.project_id,
    issueId,
    projectIdentifier,
    sequenceId: issueDetail?.sequence_id,
  });

  return (
    <>
      {/* Single sticky column containing both identifier and workitem */}
      <td
        id={`issue-${issueId}`}
        aria-label={issueDetail.name}
        ref={cellRef}
        tabIndex={0}
        style={{ boxShadow: isScrolled.current ? "var(--shadow-direction-right)" : undefined }}
        className={cn(
          "group/list-block relative left-0 z-10 max-w-lg border-r border-b border-subtle bg-surface-1 md:sticky",
          (issueDetail.is_milestone || issueDetail.milestone_id) && !isIssueSelected && ISSUE_MILESTONE_ROW_CLASS
        )}
      >
        <ControlLink
          href={workItemLink}
          onClick={() => handleIssuePeekOverview(issueDetail)}
          data-issue-peek-trigger={issueDetail.tempId ? undefined : true}
          className="outline-none"
          disabled={!!issueDetail?.tempId}
        >
          <Row
            className={cn(
              "group clickable z-10 flex h-11 w-full cursor-pointer items-center bg-transparent text-13 group-[.selected-issue-row]:bg-accent-primary/5 group-[.selected-issue-row]:hover:bg-accent-primary/10",
              {
                "outline outline-1 -outline-offset-1 outline-accent-strong":
                  getIsIssuePeeked(issueDetail.id) && nestingLevel === peekIssue?.nestingLevel,
              }
            )}
          >
            {/* Identifier section - conditionally rendered */}
            <IssueIdentifierCell
              visible={!!displayProperties?.key}
              projectId={issueDetail.project_id}
              projectIdentifier={projectIdentifier}
              sequenceId={issueDetail.sequence_id}
            />

            {/* Workitem section */}
            <div
              className={cn("flex flex-grow items-center gap-0.5 py-2", {
                "min-w-[360px]": !displayProperties?.key,
                "min-w-60": displayProperties?.key,
              })}
            >
              {/* select checkbox */}
              <IssueSelectionCell
                projectId={projectId}
                issueProjectId={issueDetail.project_id}
                canSelect={canSelectIssues}
                isSelected={isIssueSelected}
                issueId={issueDetail.id}
                selectionHelpers={selectionHelpers}
              />

              {/* sub issues indentation */}
              {nestingLevel !== 0 && <div style={{ width: subIssueIndentation }} />}

              {/* sub-issues chevron */}
              <div className="grid size-4 place-items-center">
                <SubIssuesChevron count={subIssuesCount} isExpanded={isExpanded} onToggle={handleToggleExpand} />
              </div>

              <WorkItemTypeIcon projectId={issueDetail.project_id} typeId={issueDetail.type_id} />

              <div className="my-auto flex h-full w-full items-center justify-between gap-2 truncate">
                <div className="line-clamp-1 w-full text-14 text-primary">
                  <div className="w-full overflow-hidden">
                    <Tooltip label={issueDetail.name} layout="stacked" disabled={isMobile}>
                      <div
                        className="h-full w-full cursor-pointer truncate pr-4 text-left text-13 text-primary focus:outline-none"
                        tabIndex={-1}
                      >
                        {issueDetail.name}
                      </div>
                    </Tooltip>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
                  <IssueMilestoneToggle
                    isMilestone={Boolean(issueDetail.is_milestone)}
                    disabled={disableUserActions || !!issueDetail.tempId}
                    revealOnGroupHover
                    onToggle={() => {
                      void updateIssue?.(issueDetail.project_id, issueDetail.id, {
                        is_milestone: !issueDetail.is_milestone,
                      });
                    }}
                  />
                  {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- pre-existing mouse-only interaction, kept as-is */}
                  <div
                    className={`opacity-0 transition-opacity group-hover:opacity-100 ${isMenuActive ? "!opacity-100" : ""}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {quickActions({
                      issue: issueDetail,
                      parentRef: cellRef,
                      customActionButton,
                      portalElement: portalElement.current,
                    })}
                  </div>
                </div>
              </div>
            </div>
          </Row>
        </ControlLink>
      </td>
      {/* Rest of the columns */}
      {spreadsheetColumnsList.map((property) => (
        <IssueColumn
          key={property}
          displayProperties={displayProperties}
          issueDetail={issueDetail}
          disableUserActions={disableUserActions}
          property={property}
          updateIssue={updateIssue}
          isEstimateEnabled={isEstimateEnabled}
        />
      ))}
      <td aria-hidden="true" className="w-12 min-w-12 border-b border-subtle" />
    </>
  );
});
