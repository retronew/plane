/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { ApplyStateTemplate } from "./apply-template";
import { observer } from "mobx-react";
import useSWR from "swr";
// components
import { Switch } from "@makeplane/propel/components/switch";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { IState, TStateGroups, TStateOperationsCallbacks } from "@plane/types";
import { EUserProjectRoles } from "@plane/types";
import { ProjectStateLoader, GroupList } from "@/components/project-states";
import { SettingsBoxedControlItem } from "@/components/settings/boxed-control-item";
// hooks
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
import { useProjectWorkflow } from "@/hooks/store/use-project-workflow";

type TProjectState = {
  workspaceSlug: string;
  projectId: string;
};

export const ProjectStateRoot = observer(function ProjectStateRoot(props: TProjectState) {
  const { workspaceSlug, projectId } = props;
  // hooks
  const {
    groupedProjectStates,
    fetchProjectStates,
    createState,
    moveStatePosition,
    updateState,
    deleteState,
    markStateAsDefault,
  } = useProjectState();
  const { getProjectById, updateProject } = useProject();
  const { allowPermissions } = useUserPermissions();
  const workflowStore = useProjectWorkflow(projectId);
  const { t } = useTranslation();
  const [updatingCommentRule, setUpdatingCommentRule] = useState(false);
  // derived values
  const project = getProjectById(projectId);
  const isEditable = allowPermissions(
    [EUserProjectRoles.ADMIN],
    EUserPermissionsLevel.PROJECT,
    workspaceSlug,
    projectId
  );

  // Fetching all project states
  useSWR(
    workspaceSlug && projectId ? `PROJECT_STATES_${workspaceSlug}_${projectId}` : null,
    workspaceSlug && projectId ? () => fetchProjectStates(workspaceSlug.toString(), projectId.toString()) : null,
    { revalidateIfStale: true, revalidateOnFocus: false, dedupingInterval: 0 }
  );

  // State operations callbacks
  const stateOperationsCallbacks: TStateOperationsCallbacks = useMemo(
    () => ({
      createState: async (data: Partial<IState>) => createState(workspaceSlug, projectId, data),
      updateState: async (stateId: string, data: Partial<IState>) =>
        updateState(workspaceSlug, projectId, stateId, data),
      deleteState: async (stateId: string) => deleteState(workspaceSlug, projectId, stateId),
      moveStatePosition: async (stateId: string, data: Partial<IState>) =>
        moveStatePosition(workspaceSlug, projectId, stateId, data),
      markStateAsDefault: async (stateId: string) => markStateAsDefault(workspaceSlug, projectId, stateId),
    }),
    [workspaceSlug, projectId, createState, moveStatePosition, updateState, deleteState, markStateAsDefault]
  );

  // Loader
  if (!groupedProjectStates) return <ProjectStateLoader />;

  return (
    <>
      {isEditable && (
        <ApplyStateTemplate
          workspaceSlug={workspaceSlug}
          projectId={projectId}
          states={Object.values(groupedProjectStates).flat()}
          onApplied={() => fetchProjectStates(workspaceSlug, projectId)}
        />
      )}
      <div className="mb-4">
        <SettingsBoxedControlItem
          title={t("web.state_change_comment.setting_title")}
          description={t("web.state_change_comment.setting_description")}
          control={
            <Switch
              size="md"
              checked={Boolean(project?.require_comment_on_state_change)}
              disabled={!isEditable || updatingCommentRule}
              aria-label={t("web.state_change_comment.setting_title")}
              onCheckedChange={async (checked) => {
                setUpdatingCommentRule(true);
                try {
                  await updateProject(workspaceSlug, projectId, { require_comment_on_state_change: checked });
                } catch {
                  setToast({
                    type: "error",
                    title: t("error"),
                    message: t("web.failed_to_perform_this_action"),
                  });
                } finally {
                  setUpdatingCommentRule(false);
                }
              }}
            />
          }
        />
      </div>
      <GroupList
        groupedStates={groupedProjectStates}
        stateOperationsCallbacks={stateOperationsCallbacks}
        isEditable={isEditable}
        disabledStateGroups={{
          groups: getProjectById(projectId)?.disabled_state_groups ?? [],
          onChange: async (group: TStateGroups, enabled: boolean) => {
            const current = getProjectById(projectId)?.disabled_state_groups ?? [];
            const next = enabled ? current.filter((entry) => entry !== group) : [...new Set([...current, group])];
            await updateProject(workspaceSlug, projectId, { disabled_state_groups: next });
            await workflowStore.refreshAfterStateChange(workspaceSlug, projectId).catch(() => undefined);
          },
        }}
      />
    </>
  );
});
