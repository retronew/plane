/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { ChevronRightOutline } from "@makeplane/propel/icons";
import type { IGroupHeaderProps } from "@plane/types";
import { cn } from "@plane/utils";

export function GroupHeader({ group, itemCount, onToggleGroup, isCollapsed }: IGroupHeaderProps) {
  return (
    <button
      type="button"
      aria-expanded={!isCollapsed}
      onClick={() => onToggleGroup(group.id)}
      className="flex w-full cursor-pointer items-center gap-2 px-5 py-2.5 text-13 font-semibold text-primary"
    >
      <ChevronRightOutline
        className={cn("size-3.5 shrink-0 text-tertiary transition-transform duration-150", {
          "rotate-90": !isCollapsed,
        })}
      />
      {group.icon}
      <span className="truncate">{group.name}</span>
      <span className="rounded-full bg-layer-3 px-1.5 py-0.5 text-11 leading-none font-medium text-secondary tabular-nums">
        {itemCount}
      </span>
    </button>
  );
}
