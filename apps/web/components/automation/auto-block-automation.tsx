import { useParams } from "react-router";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Switch } from "@makeplane/propel/components/switch";
import { Select, SelectTrigger, SelectContent, SelectList, SelectItem } from "@makeplane/propel/components/select";
import { EUserPermissions, EUserPermissionsLevel, EIconSize } from "@plane/constants";
import { StateGroupIcon } from "@plane/blocks/icons";
import { useTranslation } from "@plane/i18n";
import type { IProject, IState } from "@plane/types";
import { useProject } from "@/hooks/store/use-project";
import { useProjectState } from "@/hooks/store/use-project-state";
import { useUserPermissions } from "@/hooks/store/user";
import {
  configurationKey,
  workspaceConfigurationService,
  type ProjectCategory,
} from "@/services/workspace-configuration.service";
import { AutomationSettingCard } from "./setting-card";

const AUTO_DETECT_VALUE = "__auto__";

function findDefaultBlockedState(states: IState[]): IState | undefined {
  return states.find((s) => s.icon === "blocked") ?? states.find((s) => /阻塞|blocked/i.test(s.name));
}

function findDefaultBlockedProjectStatus(statuses: ProjectCategory[]): ProjectCategory | undefined {
  return statuses.find((s) => /阻塞|blocked/i.test(s.name));
}

function findDefaultRestoreProjectStatus(statuses: ProjectCategory[]): ProjectCategory | undefined {
  return statuses.find((s) => /进行中|in progress/i.test(s.name)) ?? statuses.find((s) => s.group === "execution");
}

export const AutoBlockAutomation = observer(function AutoBlockAutomation({
  handleChange,
  disabled = false,
}: {
  handleChange: (data: Partial<IProject>) => Promise<void>;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { workspaceSlug } = useParams();
  const { currentProjectDetails: project } = useProject();
  const { projectStates } = useProjectState();
  const { allowPermissions } = useUserPermissions();

  const { data: projectStatuses = [] } = useSWR<ProjectCategory[]>(
    workspaceSlug ? configurationKey(workspaceSlug, "project-categories/status") : null,
    () =>
      workspaceSlug
        ? workspaceConfigurationService.list<ProjectCategory>(workspaceSlug, "project-categories/status")
        : []
  );

  const editable = !disabled && !!project && allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT);
  const enabled = !!project?.auto_block_overdue;
  const states = projectStates ?? [];

  const defaultBlockedState = findDefaultBlockedState(states);
  const defaultBlockedProjectStatus = findDefaultBlockedProjectStatus(projectStatuses);
  const defaultRestoreProjectStatus = findDefaultRestoreProjectStatus(projectStatuses);

  const selectedState = states.find((s) => s.id === project?.auto_block_state) ?? null;
  const selectedBlockedStatus = projectStatuses.find((s) => s.id === project?.auto_block_project_status) ?? null;
  const selectedRestoreStatus = projectStatuses.find((s) => s.id === project?.auto_unblock_project_status) ?? null;

  const autoDetectLabel = t("project_settings.automations.auto-block.auto_detect");

  return (
    <AutomationSettingCard
      expanded={enabled}
      title={t("project_settings.automations.auto-block.title")}
      description={t("project_settings.automations.auto-block.description")}
      control={
        <Switch
          size="md"
          checked={enabled}
          disabled={!editable}
          aria-label={t("project_settings.automations.auto-block.title")}
          onCheckedChange={(checked) =>
            void handleChange(
              checked
                ? {
                    auto_block_overdue: true,
                    auto_block_state: project?.auto_block_state ?? defaultBlockedState?.id ?? null,
                    auto_block_project_status:
                      project?.auto_block_project_status ?? defaultBlockedProjectStatus?.id ?? null,
                    auto_unblock_project_status:
                      project?.auto_unblock_project_status ?? defaultRestoreProjectStatus?.id ?? null,
                  }
                : { auto_block_overdue: false }
            ).catch(() => undefined)
          }
        />
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 flex-1 text-13 font-medium">
            {t("project_settings.automations.auto-block.work_item_state")}
          </p>
          <div className="w-52 max-w-[50%] shrink-0 [&_button]:w-full [&_button]:min-w-0">
            <Select<string>
              value={selectedState?.id ?? AUTO_DETECT_VALUE}
              items={[
                { value: AUTO_DETECT_VALUE, label: autoDetectLabel },
                ...states.map((state) => ({ value: state.id, label: state.name })),
              ]}
              disabled={!editable || !enabled}
              onValueChange={(value) => {
                if (value) {
                  void handleChange({
                    auto_block_state: value === AUTO_DETECT_VALUE ? null : value,
                  }).catch(() => undefined);
                }
              }}
            >
              <SelectTrigger
                aria-label={t("project_settings.automations.auto-block.work_item_state")}
                size="lg"
                width="fit"
                placeholder={autoDetectLabel}
                icon={
                  selectedState ? (
                    <StateGroupIcon
                      stateGroup={selectedState.group}
                      color={selectedState.color}
                      icon={selectedState.icon}
                      size={EIconSize.LG}
                    />
                  ) : undefined
                }
              />
              <SelectContent sizing="anchor-fixed">
                <SelectList>
                  <SelectItem value={AUTO_DETECT_VALUE} label={autoDetectLabel} />
                  {states.map((state) => (
                    <SelectItem
                      key={state.id}
                      value={state.id}
                      label={state.name}
                      icon={
                        <StateGroupIcon
                          stateGroup={state.group}
                          color={state.color}
                          icon={state.icon}
                          size={EIconSize.LG}
                        />
                      }
                    />
                  ))}
                </SelectList>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 flex-1 text-13 font-medium">
            {t("project_settings.automations.auto-block.project_blocked_status")}
          </p>
          <div className="w-52 max-w-[50%] shrink-0 [&_button]:w-full [&_button]:min-w-0">
            <Select<string>
              value={selectedBlockedStatus?.id ?? AUTO_DETECT_VALUE}
              items={[
                { value: AUTO_DETECT_VALUE, label: autoDetectLabel },
                ...projectStatuses.map((status) => ({ value: status.id, label: status.name })),
              ]}
              disabled={!editable || !enabled}
              onValueChange={(value) => {
                if (value) {
                  void handleChange({
                    auto_block_project_status: value === AUTO_DETECT_VALUE ? null : value,
                  }).catch(() => undefined);
                }
              }}
            >
              <SelectTrigger
                aria-label={t("project_settings.automations.auto-block.project_blocked_status")}
                size="lg"
                width="fit"
                placeholder={autoDetectLabel}
              />
              <SelectContent sizing="anchor-fixed">
                <SelectList>
                  <SelectItem value={AUTO_DETECT_VALUE} label={autoDetectLabel} />
                  {projectStatuses.map((status) => (
                    <SelectItem key={status.id} value={status.id} label={status.name} />
                  ))}
                </SelectList>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4">
          <p className="min-w-0 flex-1 text-13 font-medium">
            {t("project_settings.automations.auto-block.project_restore_status")}
          </p>
          <div className="w-52 max-w-[50%] shrink-0 [&_button]:w-full [&_button]:min-w-0">
            <Select<string>
              value={selectedRestoreStatus?.id ?? AUTO_DETECT_VALUE}
              items={[
                { value: AUTO_DETECT_VALUE, label: autoDetectLabel },
                ...projectStatuses.map((status) => ({ value: status.id, label: status.name })),
              ]}
              disabled={!editable || !enabled}
              onValueChange={(value) => {
                if (value) {
                  void handleChange({
                    auto_unblock_project_status: value === AUTO_DETECT_VALUE ? null : value,
                  }).catch(() => undefined);
                }
              }}
            >
              <SelectTrigger
                aria-label={t("project_settings.automations.auto-block.project_restore_status")}
                size="lg"
                width="fit"
                placeholder={autoDetectLabel}
              />
              <SelectContent sizing="anchor-fixed">
                <SelectList>
                  <SelectItem value={AUTO_DETECT_VALUE} label={autoDetectLabel} />
                  {projectStatuses.map((status) => (
                    <SelectItem key={status.id} value={status.id} label={status.name} />
                  ))}
                </SelectList>
              </SelectContent>
            </Select>
          </div>
        </div>

        <p className="text-12 text-tertiary">{t("project_settings.automations.auto-block.hint")}</p>
      </div>
    </AutomationSettingCard>
  );
});
