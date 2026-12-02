/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

export type TProjectMilestoneStatus = "planned" | "in_progress" | "completed" | "cancelled";

export interface IProjectMilestone {
  id: string;
  project_id: string;
  workspace_id: string;
  name: string;
  description: string;
  target_date: string | null;
  status: TProjectMilestoneStatus;
  color: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
  total_issues: number;
  completed_issues: number;
  cancelled_issues: number;
  started_issues: number;
  unstarted_issues: number;
  backlog_issues: number;
}
