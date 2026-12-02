/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Flag } from "lucide-react";
import useSWR from "swr";
import { Select, type SelectVariant } from "@plane/blocks/select";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone } from "@plane/types";
import { projectMilestonesKey, projectMilestoneService } from "@/services/project/project-milestone.service";

type MilestoneOption = {
  id: string;
  name: string;
  color?: string;
  isNone?: boolean;
};

const NONE_ID = "__none__";

const renderMilestoneIcon = (opt: MilestoneOption) => (
  <Flag
    className={opt.isNone ? "size-3.5 text-tertiary" : "size-3.5"}
    style={opt.isNone ? undefined : { color: opt.color || "#f59e0b" }}
  />
);

type Props = {
  workspaceSlug: string;
  projectId: string;
  value: string | null | undefined;
  onChange: (milestoneId: string | null) => void;
  disabled?: boolean;
  size?: "sm" | "md";
  compact?: boolean;
  variant?: SelectVariant;
};

export const MilestoneSelect = observer(function MilestoneSelect({
  workspaceSlug,
  projectId,
  value,
  onChange,
  disabled = false,
  size = "md",
  compact = false,
  variant,
}: Props) {
  const { t } = useTranslation();
  const { data: milestones = [] } = useSWR<IProjectMilestone[]>(
    workspaceSlug && projectId ? projectMilestonesKey(workspaceSlug, projectId) : null,
    () => projectMilestoneService.list(workspaceSlug, projectId)
  );

  const noneOption: MilestoneOption = { id: NONE_ID, name: t("web.milestones.none"), isNone: true };
  const options: MilestoneOption[] = [
    noneOption,
    ...milestones.map((m) => ({ id: m.id, name: m.name, color: m.color })),
  ];

  const selected = milestones.find((m) => m.id === value) ?? null;
  const currentOption: MilestoneOption = selected
    ? { id: selected.id, name: selected.name, color: selected.color }
    : noneOption;
  const resolvedVariant: SelectVariant = variant ?? (compact || size === "sm" ? "pill-sm" : "pill-md");
  const placeholderLabel = compact ? t("web.milestones.singular") : t("web.milestones.none");

  return (
    <Select<MilestoneOption>
      getValues={() => options}
      value={currentOption}
      onChange={(next) => {
        if (!next) return;
        onChange(next === NONE_ID ? null : (next as string));
      }}
      getOptionValue={(opt) => opt.id}
      getOptionLabel={(opt) => opt.name}
      getOptionIcon={renderMilestoneIcon}
      disabled={disabled}
      showSearch={milestones.length > 5}
      pinSelected={false}
    >
      <Select.Trigger<MilestoneOption>
        variant={resolvedVariant}
        aria-label={t("web.milestones.singular")}
        prependIcon={(opts) => (opts[0] ? renderMilestoneIcon(opts[0]) : undefined)}
        label={(opts) => (opts[0] && !opts[0].isNone ? opts[0].name : placeholderLabel)}
      >
        {selected ? selected.name : placeholderLabel}
      </Select.Trigger>
    </Select>
  );
});
