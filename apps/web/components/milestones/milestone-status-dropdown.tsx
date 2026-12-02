/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { ModuleStatusIcon, type TModuleStatus } from "@plane/blocks/icons";
import { Select } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { TProjectMilestoneStatus } from "@plane/types";

type MilestoneStatusOption = {
  value: TProjectMilestoneStatus;
  iconStatus: TModuleStatus;
  i18nKey: string;
};

export const MILESTONE_STATUS_OPTIONS: MilestoneStatusOption[] = [
  { value: "planned", iconStatus: "planned", i18nKey: "web.milestones.status_planned" },
  { value: "in_progress", iconStatus: "in-progress", i18nKey: "web.milestones.status_in_progress" },
  { value: "completed", iconStatus: "completed", i18nKey: "web.milestones.status_completed" },
  { value: "cancelled", iconStatus: "cancelled", i18nKey: "web.milestones.status_cancelled" },
];

const renderMilestoneStatusIcon = (option: MilestoneStatusOption) => <ModuleStatusIcon status={option.iconStatus} />;

type Props = {
  value: TProjectMilestoneStatus;
  disabled?: boolean;
  variant?: "pill-sm" | "pill-md";
  onChange: (status: TProjectMilestoneStatus) => void;
};

export const MilestoneStatusDropdown = observer(function MilestoneStatusDropdown({
  value,
  disabled = false,
  variant = "pill-sm",
  onChange,
}: Props) {
  const { t } = useTranslation();
  const current = MILESTONE_STATUS_OPTIONS.find((opt) => opt.value === value) ?? MILESTONE_STATUS_OPTIONS[0];

  return (
    <Select<MilestoneStatusOption>
      getValues={() => MILESTONE_STATUS_OPTIONS}
      value={current}
      onChange={(val) => {
        if (val && val !== value) onChange(val as TProjectMilestoneStatus);
      }}
      getOptionValue={(opt) => opt.value}
      getOptionLabel={(opt) => t(opt.i18nKey)}
      getOptionIcon={renderMilestoneStatusIcon}
      disabled={disabled}
      showSearch={false}
      pinSelected={false}
    >
      <Select.Trigger<MilestoneStatusOption>
        variant={variant}
        prependIcon={(opts) => (opts[0] ? renderMilestoneStatusIcon(opts[0]) : undefined)}
        label={(opts) => (opts[0] ? t(opts[0].i18nKey) : "")}
      >
        {t(current.i18nKey)}
      </Select.Trigger>
    </Select>
  );
});
