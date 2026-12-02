/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useMemo } from "react";
import { Flag, MessageSquare } from "lucide-react";
import { projectMilestoneService } from "@/services/project/project-milestone.service";
import {
  AtOutline,
  CalendarOutline,
  CyclesOutline,
  DueDateOutline,
  LabelsOutline,
  MembersOutline,
  ModuleOutline,
  PriorityOutline,
  ProjectsOutline,
  StartDateOutline,
  StateOutline,
  UserOutline,
  AlignLeftOutline,
} from "@makeplane/propel/icons";
// plane imports
import { Avatar } from "@makeplane/propel/components/avatar";
import { ProjectLogo } from "@plane/blocks/emoji-icon-picker";
import { CycleGroupIcon, PriorityIcon, StateGroupIcon } from "@plane/blocks/icons";
import type {
  ICycle,
  IState,
  IUserLite,
  TFilterConfig,
  IIssueLabel,
  IModule,
  IProject,
  TWorkItemFilterProperty,
  IFilterOption,
} from "@plane/types";

import { COMPARISON_OPERATOR, FILTER_FIELD_TYPE } from "@plane/types";
import { useTranslation } from "@plane/i18n";
import {
  getAssigneeFilterConfig,
  getCreatedAtFilterConfig,
  getCreatedByFilterConfig,
  getCycleFilterConfig,
  getFileURL,
  getLabelFilterConfig,
  getMentionFilterConfig,
  getModuleFilterConfig,
  getPriorityFilterConfig,
  getProjectFilterConfig,
  getStartDateFilterConfig,
  getStateFilterConfig,
  getStateGroupFilterConfig,
  getSubscriberFilterConfig,
  getTargetDateFilterConfig,
  getUpdatedAtFilterConfig,
  isLoaderReady,
} from "@plane/utils";
// store hooks
import { useCycle } from "@/hooks/store/use-cycle";
import { useLabel } from "@/hooks/store/use-label";
import { useMember } from "@/hooks/store/use-member";
import { useModule } from "@/hooks/store/use-module";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
// plane web imports
import { useFiltersOperatorConfigs } from "@/hooks/rich-filters/use-filters-operator-configs";

export type TWorkItemFiltersEntityProps = {
  workspaceSlug: string;
  cycleIds?: string[];
  labelIds?: string[];
  memberIds?: string[];
  moduleIds?: string[];
  projectId?: string;
  projectIds?: string[];
  stateIds?: string[];
};

export type TUseWorkItemFiltersConfigProps = {
  allowedFilters: TWorkItemFilterProperty[];
} & TWorkItemFiltersEntityProps;

export type TWorkItemFiltersConfig = {
  areAllConfigsInitialized: boolean;
  configs: TFilterConfig<TWorkItemFilterProperty>[];
  configMap: {
    [key in TWorkItemFilterProperty]?: TFilterConfig<TWorkItemFilterProperty>;
  };
  isFilterEnabled: (key: TWorkItemFilterProperty) => boolean;
  members: IUserLite[];
};

export const useWorkItemFiltersConfig = (props: TUseWorkItemFiltersConfigProps): TWorkItemFiltersConfig => {
  const { allowedFilters, cycleIds, labelIds, memberIds, moduleIds, projectId, projectIds, stateIds, workspaceSlug } =
    props;
  // store hooks
  const { loader: projectLoader, getProjectById } = useProject();
  const { getCycleById, fetchWorkspaceCycles } = useCycle();
  const { getLabelById } = useLabel();
  const { getModuleById, fetchWorkspaceModules } = useModule();
  const { t } = useTranslation();
  const { getStateById } = useProjectState();
  const { getUserDetails } = useMember();
  // derived values
  const operatorConfigs = useFiltersOperatorConfigs({ workspaceSlug });
  const filtersToShow = useMemo(() => new Set(allowedFilters), [allowedFilters]);
  const project = useMemo(() => getProjectById(projectId), [projectId, getProjectById]);
  const members: IUserLite[] | undefined = useMemo(
    () =>
      memberIds
        ? (memberIds.map((memberId) => getUserDetails(memberId)).filter((member) => member) as IUserLite[])
        : undefined,
    [memberIds, getUserDetails]
  );
  const workItemStates: IState[] | undefined = useMemo(
    () =>
      stateIds ? (stateIds.map((stateId) => getStateById(stateId)).filter((state) => state) as IState[]) : undefined,
    [stateIds, getStateById]
  );
  const workItemLabels: IIssueLabel[] | undefined = useMemo(
    () =>
      labelIds
        ? (labelIds.map((labelId) => getLabelById(labelId)).filter((label) => label) as IIssueLabel[])
        : undefined,
    [labelIds, getLabelById]
  );
  const cycles = useMemo(
    () => (cycleIds ? (cycleIds.map((cycleId) => getCycleById(cycleId)).filter((cycle) => cycle) as ICycle[]) : []),
    [cycleIds, getCycleById]
  );
  const modules = useMemo(
    () =>
      moduleIds ? (moduleIds.map((moduleId) => getModuleById(moduleId)).filter((module) => module) as IModule[]) : [],
    [moduleIds, getModuleById]
  );
  const projects = useMemo(
    () => (projectIds ? (projectIds.map((id) => getProjectById(id)).filter((item) => item) as IProject[]) : []),
    [projectIds, getProjectById]
  );
  const areAllConfigsInitialized = useMemo(() => isLoaderReady(projectLoader), [projectLoader]);

  /**
   * Checks if a filter is enabled based on the filters to show.
   * @param key - The filter key.
   * @param level - The level of the filter.
   * @returns True if the filter is enabled, false otherwise.
   */
  const isFilterEnabled = useCallback((key: TWorkItemFilterProperty) => filtersToShow.has(key), [filtersToShow]);

  // state group filter config
  const stateGroupFilterConfig = useMemo(
    () =>
      getStateGroupFilterConfig<TWorkItemFilterProperty>("state_group")({
        isEnabled: isFilterEnabled("state_group"),
        filterIcon: StateOutline,
        getOptionIcon: (stateGroupKey) => <StateGroupIcon stateGroup={stateGroupKey} />,
        ...operatorConfigs,
      }),
    [isFilterEnabled, operatorConfigs]
  );

  // state filter config
  const stateFilterConfig = useMemo(
    () =>
      getStateFilterConfig<TWorkItemFilterProperty>("state_id")({
        isEnabled: isFilterEnabled("state_id") && workItemStates !== undefined,
        filterIcon: StateOutline,
        getOptionIcon: (state) => <StateGroupIcon stateGroup={state.group} color={state.color} icon={state.icon} />,
        states: workItemStates ?? [],
        ...operatorConfigs,
      }),
    [isFilterEnabled, workItemStates, operatorConfigs]
  );

  // label filter config
  const labelFilterConfig = useMemo(
    () =>
      getLabelFilterConfig<TWorkItemFilterProperty>("label_id")({
        isEnabled: isFilterEnabled("label_id") && workItemLabels !== undefined,
        filterIcon: LabelsOutline,
        labels: workItemLabels ?? [],
        getOptionIcon: (color) => (
          <span className="flex size-2.5 flex-shrink-0 rounded-full" style={{ backgroundColor: color }} />
        ),
        ...operatorConfigs,
      }),
    [isFilterEnabled, workItemLabels, operatorConfigs]
  );

  // cycle filter config
  const cycleFilterConfig = useMemo(
    () =>
      getCycleFilterConfig<TWorkItemFilterProperty>("cycle_id")({
        isEnabled: isFilterEnabled("cycle_id") && (!projectId || project?.cycle_view === true),
        filterIcon: CyclesOutline,
        getOptionIcon: (cycleGroup) => <CycleGroupIcon cycleGroup={cycleGroup} className="h-3.5 w-3.5 flex-shrink-0" />,
        cycles: cycles ?? [],
        ...operatorConfigs,
      }),
    [isFilterEnabled, projectId, project?.cycle_view, cycles, operatorConfigs]
  );

  // module filter config
  const moduleFilterConfig = useMemo(
    () =>
      getModuleFilterConfig<TWorkItemFilterProperty>("module_id")({
        isEnabled: isFilterEnabled("module_id") && (!projectId || project?.module_view === true),
        filterIcon: ModuleOutline,
        getOptionIcon: () => <ModuleOutline className="h-3 w-3 flex-shrink-0" />,
        modules: modules ?? [],
        ...operatorConfigs,
      }),
    [isFilterEnabled, projectId, project?.module_view, modules, operatorConfigs]
  );

  // assignee filter config
  const assigneeFilterConfig = useMemo(
    () =>
      getAssigneeFilterConfig<TWorkItemFilterProperty>("assignee_id")({
        isEnabled: isFilterEnabled("assignee_id") && members !== undefined,
        filterIcon: MembersOutline,
        members: members ?? [],
        getOptionIcon: (memberDetails) => (
          <Avatar
            alt={memberDetails.display_name}
            fallback={memberDetails.display_name?.[0]?.toUpperCase()}
            src={getFileURL(memberDetails.avatar_url)}
            size="2xs"
          />
        ),
        ...operatorConfigs,
      }),
    [isFilterEnabled, members, operatorConfigs]
  );

  // mention filter config
  const mentionFilterConfig = useMemo(
    () =>
      getMentionFilterConfig<TWorkItemFilterProperty>("mention_id")({
        isEnabled: isFilterEnabled("mention_id") && members !== undefined,
        filterIcon: AtOutline,
        members: members ?? [],
        getOptionIcon: (memberDetails) => (
          <Avatar
            alt={memberDetails.display_name}
            fallback={memberDetails.display_name?.[0]?.toUpperCase()}
            src={getFileURL(memberDetails.avatar_url)}
            size="2xs"
          />
        ),
        ...operatorConfigs,
      }),
    [isFilterEnabled, members, operatorConfigs]
  );

  // created by filter config
  const createdByFilterConfig = useMemo(
    () =>
      getCreatedByFilterConfig<TWorkItemFilterProperty>("created_by_id")({
        isEnabled: isFilterEnabled("created_by_id") && members !== undefined,
        filterIcon: UserOutline,
        members: members ?? [],
        getOptionIcon: (memberDetails) => (
          <Avatar
            alt={memberDetails.display_name}
            fallback={memberDetails.display_name?.[0]?.toUpperCase()}
            src={getFileURL(memberDetails.avatar_url)}
            size="2xs"
          />
        ),
        ...operatorConfigs,
      }),
    [isFilterEnabled, members, operatorConfigs]
  );

  // subscriber filter config
  const subscriberFilterConfig = useMemo(
    () =>
      getSubscriberFilterConfig<TWorkItemFilterProperty>("subscriber_id")({
        isEnabled: isFilterEnabled("subscriber_id") && members !== undefined,
        filterIcon: MembersOutline,
        members: members ?? [],
        getOptionIcon: (memberDetails) => (
          <Avatar
            alt={memberDetails.display_name}
            fallback={memberDetails.display_name?.[0]?.toUpperCase()}
            src={getFileURL(memberDetails.avatar_url)}
            size="2xs"
          />
        ),
        ...operatorConfigs,
      }),
    [isFilterEnabled, members, operatorConfigs]
  );

  // has comments filter config
  const hasCommentsFilterConfig = useMemo<TFilterConfig<TWorkItemFilterProperty>>(
    () => ({
      id: "has_comments",
      label: t("web.has_comments"),
      icon: MessageSquare,
      isEnabled: isFilterEnabled("has_comments"),
      supportedOperatorConfigsMap: new Map([
        [
          COMPARISON_OPERATOR.EXACT,
          {
            type: FILTER_FIELD_TYPE.SINGLE_SELECT,
            isOperatorEnabled: true,
            getOptions: () => [
              { value: "true", label: t("web.has_comments_yes") },
              { value: "false", label: t("web.has_comments_no") },
            ],
          },
        ],
      ]),
    }),
    [isFilterEnabled, t]
  );

  // commented by filter config
  const commentedByFilterConfig = useMemo<TFilterConfig<TWorkItemFilterProperty>>(
    () => ({
      ...getSubscriberFilterConfig<TWorkItemFilterProperty>("commented_by_id")({
        isEnabled: isFilterEnabled("commented_by_id") && members !== undefined,
        filterIcon: MessageSquare,
        members: members ?? [],
        getOptionIcon: (memberDetails) => (
          <Avatar
            alt={memberDetails.display_name}
            fallback={memberDetails.display_name?.[0]?.toUpperCase()}
            src={getFileURL(memberDetails.avatar_url)}
            size="2xs"
          />
        ),
        ...operatorConfigs,
      }),
      label: t("web.commented_by"),
    }),
    [isFilterEnabled, members, operatorConfigs, t]
  );

  // milestone filter config (project-scoped, only when project milestone_view is enabled)
  const currentProject = projectId ? getProjectById(projectId) : undefined;
  const milestoneFilterConfig = useMemo<TFilterConfig<TWorkItemFilterProperty>>(
    () => ({
      id: "milestone_id",
      label: t("web.milestones.singular"),
      icon: Flag,
      isEnabled: isFilterEnabled("milestone_id") && Boolean(projectId && currentProject?.milestone_view),
      supportedOperatorConfigsMap: new Map([
        [
          COMPARISON_OPERATOR.IN,
          {
            type: FILTER_FIELD_TYPE.MULTI_SELECT,
            isOperatorEnabled: true,
            singleValueOperator: COMPARISON_OPERATOR.EXACT,
            getOptions: async () => {
              if (!workspaceSlug || !projectId) return [];
              const items = await projectMilestoneService.list(workspaceSlug, projectId);
              return items.map((m) => ({
                value: m.id,
                label: m.name,
                icon: <Flag className="size-3 text-[#d97706]" />,
              }));
            },
          },
        ],
      ]),
    }),
    [currentProject?.milestone_view, isFilterEnabled, projectId, t, workspaceSlug]
  );

  // priority filter config
  const priorityFilterConfig = useMemo(
    () =>
      getPriorityFilterConfig<TWorkItemFilterProperty>("priority")({
        isEnabled: isFilterEnabled("priority"),
        filterIcon: PriorityOutline,
        getOptionIcon: (priority) => <PriorityIcon priority={priority} />,
        ...operatorConfigs,
      }),
    [isFilterEnabled, operatorConfigs]
  );

  // start date filter config
  const startDateFilterConfig = useMemo(
    () =>
      getStartDateFilterConfig<TWorkItemFilterProperty>("start_date")({
        isEnabled: true,
        filterIcon: StartDateOutline,
        ...operatorConfigs,
      }),
    [operatorConfigs]
  );

  // target date filter config
  const targetDateFilterConfig = useMemo(
    () =>
      getTargetDateFilterConfig<TWorkItemFilterProperty>("target_date")({
        isEnabled: true,
        filterIcon: DueDateOutline,
        ...operatorConfigs,
      }),
    [operatorConfigs]
  );

  // created at filter config
  const createdAtFilterConfig = useMemo(
    () =>
      getCreatedAtFilterConfig<TWorkItemFilterProperty>("created_at")({
        isEnabled: true,
        filterIcon: CalendarOutline,
        ...operatorConfigs,
      }),
    [operatorConfigs]
  );

  // updated at filter config
  const updatedAtFilterConfig = useMemo(
    () =>
      getUpdatedAtFilterConfig<TWorkItemFilterProperty>("updated_at")({
        isEnabled: true,
        filterIcon: CalendarOutline,
        ...operatorConfigs,
      }),
    [operatorConfigs]
  );

  // project filter config
  const projectFilterConfig = useMemo(
    () =>
      getProjectFilterConfig<TWorkItemFilterProperty>("project_id")({
        isEnabled: isFilterEnabled("project_id") && projects !== undefined,
        filterIcon: ProjectsOutline,
        projects: projects,
        getOptionIcon: (item) => <ProjectLogo logo={item.logo_props} size={12} />,
        ...operatorConfigs,
      }),
    [isFilterEnabled, projects, operatorConfigs]
  );

  const excludedProjectFilterConfig = useMemo(
    () => ({
      ...projectFilterConfig,
      id: "excluded_project_id" as const,
      label: t("web.exclude_projects"),
      isEnabled: isFilterEnabled("excluded_project_id"),
    }),
    [projectFilterConfig, t, isFilterEnabled]
  );

  // Keep the source cache independent of config registration and changing allowed-filter arrays.
  const workspaceRelationLoaders = useMemo(() => {
    const cached = (load: () => Promise<IFilterOption<string>[]>) => {
      let pending: Promise<IFilterOption<string>[]> | undefined;
      return () =>
        (pending ??= load().catch((error) => {
          pending = undefined;
          throw error;
        }));
    };
    return {
      cycle: cached(async () =>
        (await fetchWorkspaceCycles(workspaceSlug)).map((cycle) => ({
          id: cycle.id,
          value: cycle.id,
          label: cycle.name,
          description: getProjectById(cycle.project_id)?.name,
          icon: <CycleGroupIcon cycleGroup={cycle.status || "draft"} className="size-3.5" />,
        }))
      ),
      module: cached(async () =>
        (await fetchWorkspaceModules(workspaceSlug)).map((module) => ({
          id: module.id,
          value: module.id,
          label: module.name,
          description: getProjectById(module.project_id)?.name,
          icon: <ModuleOutline className="size-3.5" />,
        }))
      ),
    };
  }, [workspaceSlug, fetchWorkspaceCycles, fetchWorkspaceModules, getProjectById]);
  const workspaceRelationConfigs = useMemo(() => {
    if (projectId) return [cycleFilterConfig, moduleFilterConfig];
    const lazy = (config: TFilterConfig<TWorkItemFilterProperty>, load: () => Promise<IFilterOption<string>[]>) => ({
      ...config,
      supportedOperatorConfigsMap: new Map(
        [...config.supportedOperatorConfigsMap].map(([operator, field]) => [
          operator,
          "getOptions" in field ? { ...field, getOptions: load } : field,
        ])
      ),
    });
    return [
      lazy(cycleFilterConfig, workspaceRelationLoaders.cycle),
      lazy(moduleFilterConfig, workspaceRelationLoaders.module),
    ];
  }, [projectId, cycleFilterConfig, moduleFilterConfig, workspaceRelationLoaders]);
  const textConfigs = useMemo(
    () =>
      (["name", "text"] as const).map((id): TFilterConfig<TWorkItemFilterProperty> => ({
        id,
        label: t(id === "name" ? "common.filter_fields.title" : "common.filter_fields.text"),
        icon: AlignLeftOutline,
        isEnabled: true,
        supportedOperatorConfigsMap: new Map([
          [
            COMPARISON_OPERATOR.CONTAINS,
            {
              type: FILTER_FIELD_TYPE.TEXT,
              isOperatorEnabled: true,
            },
          ],
        ]),
      })),
    [t]
  );

  const stateDurationFilterConfig = useMemo<TFilterConfig<TWorkItemFilterProperty>>(
    () => ({
      id: "state_duration",
      label: t("web.state_duration"),
      icon: CalendarOutline,
      isEnabled: true,
      allowMultipleFilters: true,
      supportedOperatorConfigsMap: new Map(
        [COMPARISON_OPERATOR.GREATER_THAN, COMPARISON_OPERATOR.LESS_THAN].map((operator) => [
          operator,
          {
            type: FILTER_FIELD_TYPE.NUMBER,
            isOperatorEnabled: true,
            min: 0,
            max: 365000,
            label: t("web.state_duration"),
            unitLabel: t("web.state_duration_days"),
            description: t("web.state_duration_hint"),
          },
        ])
      ),
    }),
    [t]
  );

  const configs = useMemo(
    () => [
      ...textConfigs,
      stateFilterConfig,
      stateGroupFilterConfig,
      stateDurationFilterConfig,
      assigneeFilterConfig,
      priorityFilterConfig,
      projectFilterConfig,
      excludedProjectFilterConfig,
      mentionFilterConfig,
      labelFilterConfig,
      ...workspaceRelationConfigs,
      startDateFilterConfig,
      targetDateFilterConfig,
      createdAtFilterConfig,
      updatedAtFilterConfig,
      createdByFilterConfig,
      subscriberFilterConfig,
      hasCommentsFilterConfig,
      commentedByFilterConfig,
      milestoneFilterConfig,
    ],
    [
      textConfigs,
      stateFilterConfig,
      stateGroupFilterConfig,
      stateDurationFilterConfig,
      assigneeFilterConfig,
      priorityFilterConfig,
      projectFilterConfig,
      excludedProjectFilterConfig,
      mentionFilterConfig,
      labelFilterConfig,
      workspaceRelationConfigs,
      startDateFilterConfig,
      targetDateFilterConfig,
      createdAtFilterConfig,
      updatedAtFilterConfig,
      createdByFilterConfig,
      subscriberFilterConfig,
      hasCommentsFilterConfig,
      commentedByFilterConfig,
      milestoneFilterConfig,
    ]
  );

  const configMap = useMemo(
    () => ({
      project_id: projectFilterConfig,
      excluded_project_id: excludedProjectFilterConfig,
      state_group: stateGroupFilterConfig,
      state_duration: stateDurationFilterConfig,
      state_id: stateFilterConfig,
      label_id: labelFilterConfig,
      cycle_id: workspaceRelationConfigs[0],
      module_id: workspaceRelationConfigs[1],
      milestone_id: milestoneFilterConfig,
      name: textConfigs[0],
      text: textConfigs[1],
      assignee_id: assigneeFilterConfig,
      mention_id: mentionFilterConfig,
      created_by_id: createdByFilterConfig,
      subscriber_id: subscriberFilterConfig,
      has_comments: hasCommentsFilterConfig,
      commented_by_id: commentedByFilterConfig,
      priority: priorityFilterConfig,
      start_date: startDateFilterConfig,
      target_date: targetDateFilterConfig,
      created_at: createdAtFilterConfig,
      updated_at: updatedAtFilterConfig,
    }),
    [
      projectFilterConfig,
      excludedProjectFilterConfig,
      stateGroupFilterConfig,
      stateDurationFilterConfig,
      stateFilterConfig,
      labelFilterConfig,
      workspaceRelationConfigs,
      textConfigs,
      assigneeFilterConfig,
      mentionFilterConfig,
      createdByFilterConfig,
      subscriberFilterConfig,
      hasCommentsFilterConfig,
      commentedByFilterConfig,
      milestoneFilterConfig,
      priorityFilterConfig,
      startDateFilterConfig,
      targetDateFilterConfig,
      createdAtFilterConfig,
      updatedAtFilterConfig,
    ]
  );

  const resolvedMembers = useMemo(() => members ?? [], [members]);

  return useMemo(
    () => ({
      areAllConfigsInitialized,
      configs,
      configMap,
      isFilterEnabled,
      members: resolvedMembers,
    }),
    [areAllConfigsInitialized, configs, configMap, isFilterEnabled, resolvedMembers]
  );
};
