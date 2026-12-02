/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Flag } from "lucide-react";
import useSWR from "swr";
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone } from "@plane/types";
import { projectMilestonesKey, projectMilestoneService } from "@/services/project/project-milestone.service";

const NONE_VALUE = "__none__";

type Props = {
  workspaceSlug: string;
  projectId: string;
  value: string | null | undefined;
  onChange: (milestoneId: string | null) => void;
  disabled?: boolean;
};

export const MilestoneSelect = observer(function MilestoneSelect({
  workspaceSlug,
  projectId,
  value,
  onChange,
  disabled = false,
}: Props) {
  const { t } = useTranslation();
  const { data: milestones = [] } = useSWR<IProjectMilestone[]>(
    workspaceSlug && projectId ? projectMilestonesKey(workspaceSlug, projectId) : null,
    () => projectMilestoneService.list(workspaceSlug, projectId)
  );

  const selected = milestones.find((m) => m.id === value) ?? null;
  const noneLabel = t("web.milestones.none");

  return (
    <div className="w-full [&_button]:w-full [&_button]:min-w-0">
      <Select<string>
        value={selected?.id ?? NONE_VALUE}
        items={[{ value: NONE_VALUE, label: noneLabel }, ...milestones.map((m) => ({ value: m.id, label: m.name }))]}
        disabled={disabled}
        onValueChange={(next) => {
          if (!next) return;
          onChange(next === NONE_VALUE ? null : next);
        }}
      >
        <SelectTrigger
          aria-label={t("web.milestones.singular")}
          size="md"
          width="fit"
          placeholder={noneLabel}
          icon={<Flag className={selected ? "size-3.5 text-[#d97706]" : "size-3.5 text-tertiary"} />}
        />
        <SelectContent sizing="anchor-fixed">
          <SelectList>
            <SelectItem value={NONE_VALUE} label={noneLabel} />
            {milestones.map((m) => (
              <SelectItem key={m.id} value={m.id} label={m.name} icon={<Flag className="size-3.5 text-[#d97706]" />} />
            ))}
          </SelectList>
        </SelectContent>
      </Select>
    </div>
  );
});
