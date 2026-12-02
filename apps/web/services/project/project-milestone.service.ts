/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { API_BASE_URL } from "@plane/constants";
import type { IProjectMilestone, TProjectMilestoneStatus } from "@plane/types";
import { APIService } from "@/services/api.service";

export type TProjectMilestonePayload = {
  name: string;
  description?: string;
  target_date?: string | null;
  status?: TProjectMilestoneStatus;
  color?: string;
  sort_order?: number;
};

export const projectMilestonesKey = (workspaceSlug: string, projectId: string) =>
  `project-milestones:${workspaceSlug}:${projectId}`;

export class ProjectMilestoneService extends APIService {
  constructor() {
    super(API_BASE_URL);
  }

  async list(workspaceSlug: string, projectId: string): Promise<IProjectMilestone[]> {
    return (await this.get(`/api/workspaces/${workspaceSlug}/projects/${projectId}/milestones/`)).data;
  }

  async create(workspaceSlug: string, projectId: string, data: TProjectMilestonePayload): Promise<IProjectMilestone> {
    return (await this.post(`/api/workspaces/${workspaceSlug}/projects/${projectId}/milestones/`, data)).data;
  }

  async update(
    workspaceSlug: string,
    projectId: string,
    milestoneId: string,
    data: Partial<TProjectMilestonePayload>
  ): Promise<IProjectMilestone> {
    return (await this.patch(`/api/workspaces/${workspaceSlug}/projects/${projectId}/milestones/${milestoneId}/`, data))
      .data;
  }

  async remove(workspaceSlug: string, projectId: string, milestoneId: string): Promise<void> {
    await this.delete(`/api/workspaces/${workspaceSlug}/projects/${projectId}/milestones/${milestoneId}/`);
  }
}

export const projectMilestoneService = new ProjectMilestoneService();
