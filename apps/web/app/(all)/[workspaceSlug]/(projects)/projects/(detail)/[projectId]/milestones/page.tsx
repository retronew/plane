/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useState } from "react";
import { Link } from "react-router";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Calendar, Edit2, Flag, Plus, Trash2 } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { CircularProgress } from "@makeplane/propel/components/circular-progress";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone, TProjectMilestoneStatus } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PageHead } from "@/components/core/page-title";
import { CreateUpdateMilestoneModal } from "@/components/milestones/modal";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { projectMilestonesKey, projectMilestoneService } from "@/services/project/project-milestone.service";
import type { Route } from "./+types/page";

const STATUS_BADGE_CLASSES: Record<TProjectMilestoneStatus, string> = {
  planned: "bg-layer-3 text-secondary",
  in_progress: "bg-[#fef3c7] text-[#b45309]",
  completed: "bg-[#dcfce7] text-[#15803d]",
  cancelled: "bg-layer-3 text-tertiary line-through",
};

function ProjectMilestonesPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const { t } = useTranslation();
  const { getProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();

  const project = getProjectById(projectId);
  const workspaceAdmin = allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.WORKSPACE, workspaceSlug);
  const canEdit =
    !project?.archived_at &&
    (workspaceAdmin ||
      allowPermissions(
        [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
        EUserPermissionsLevel.PROJECT,
        workspaceSlug,
        projectId
      ));
  const isAdmin =
    workspaceAdmin ||
    allowPermissions([EUserPermissions.ADMIN], EUserPermissionsLevel.PROJECT, workspaceSlug, projectId);

  const {
    data: milestones = [],
    isLoading,
    mutate,
  } = useSWR<IProjectMilestone[]>(project?.milestone_view ? projectMilestonesKey(workspaceSlug, projectId) : null, () =>
    projectMilestoneService.list(workspaceSlug, projectId)
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<IProjectMilestone | null>(null);
  const [deleting, setDeleting] = useState<IProjectMilestone | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const statusLabel = (s: TProjectMilestoneStatus) => t(`web.milestones.status_${s}`);

  const openCreate = () => {
    setEditingMilestone(null);
    setModalOpen(true);
  };

  const openEdit = (m: IProjectMilestone) => {
    setEditingMilestone(m);
    setModalOpen(true);
  };

  const handleDelete = async () => {
    if (!deleting || isDeleting) return;
    setIsDeleting(true);
    try {
      await projectMilestoneService.remove(workspaceSlug, projectId, deleting.id);
      await mutate();
      setDeleting(null);
      setToast({ type: "success", title: t("toast.success"), message: t("web.milestones.delete") });
    } catch {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("web.something_went_wrong_please_try_again"),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const pageTitle = project?.name ? `${project.name} - ${t("web.milestones.title")}` : t("web.milestones.title");

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-surface-1">
      <PageHead title={pageTitle} />

      {/* Header */}
      <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-subtle px-5">
        <Breadcrumbs>
          {project && (
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink label={project.name} href={`/${workspaceSlug}/projects/${projectId}/overview/`} />
              }
            />
          )}
          <Breadcrumbs.Item
            component={
              <BreadcrumbLink label={t("web.milestones.title")} icon={<Flag className="size-4 text-tertiary" />} />
            }
          />
        </Breadcrumbs>

        {project?.milestone_view && canEdit && (
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="size-3.5" />}
            label={t("web.milestones.add")}
            onClick={openCreate}
          />
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6">
        {!project?.milestone_view ? (
          <div className="mx-auto mt-16 flex max-w-md flex-col items-center text-center">
            <div className="mb-3 grid size-12 place-items-center rounded-xl bg-surface-2 text-tertiary">
              <Flag className="size-6" />
            </div>
            <h2 className="text-16 font-semibold text-primary">{t("web.milestones.disabled_title")}</h2>
            <p className="mt-1.5 text-13 text-secondary">{t("web.milestones.disabled_description")}</p>
            {isAdmin && (
              <Link
                to={`/${workspaceSlug}/settings/projects/${projectId}/features/milestones/`}
                className="mt-4 inline-flex items-center rounded-md bg-accent-primary px-3.5 py-2 text-13 font-medium text-on-color hover:bg-accent-primary/90"
              >
                {t("web.milestones.enable_action")}
              </Link>
            )}
          </div>
        ) : !isLoading && milestones.length === 0 ? (
          <div className="mx-auto mt-16 flex max-w-md flex-col items-center text-center">
            <div className="mb-3 grid size-12 place-items-center rounded-xl bg-surface-2 text-tertiary">
              <Flag className="size-6" />
            </div>
            <h2 className="text-16 font-semibold text-primary">{t("web.milestones.empty_title")}</h2>
            <p className="mt-1.5 text-13 text-secondary">{t("web.milestones.empty_description")}</p>
            {canEdit && (
              <Button
                variant="primary"
                size="md"
                className="mt-4"
                icon={<Plus className="size-3.5" />}
                label={t("web.milestones.add")}
                onClick={openCreate}
              />
            )}
          </div>
        ) : (
          <div className="mx-auto max-w-4xl divide-y divide-subtle rounded-lg border border-subtle bg-surface-1">
            {milestones.map((m) => {
              const pct = m.total_issues > 0 ? Math.round((m.completed_issues / m.total_issues) * 100) : 0;
              return (
                <div key={m.id} className="flex flex-col gap-2.5 px-5 py-4 hover:bg-layer-1-hover/50">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Flag className="size-4 shrink-0 text-[#d97706]" />
                        <h3 className="truncate text-14 font-semibold text-primary">{m.name}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-11 font-medium ${STATUS_BADGE_CLASSES[m.status]}`}
                        >
                          {statusLabel(m.status)}
                        </span>
                        {m.target_date && (
                          <span className="inline-flex items-center gap-1 text-12 text-tertiary">
                            <Calendar className="size-3" />
                            {renderFormattedDate(m.target_date)}
                          </span>
                        )}
                      </div>
                      {m.description && <p className="mt-1 text-13 text-secondary">{m.description}</p>}
                    </div>

                    {canEdit && (
                      <div className="flex shrink-0 items-center gap-1">
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label={t("web.milestones.edit")}
                          icon={<Edit2 className="size-3.5" />}
                          onClick={() => openEdit(m)}
                        />
                        <IconButton
                          variant="ghost"
                          size="sm"
                          aria-label={t("web.milestones.delete")}
                          icon={<Trash2 className="size-3.5" />}
                          onClick={() => setDeleting(m)}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 text-12 text-secondary tabular-nums">
                    <CircularProgress value={pct} size="md" />
                    <span>
                      {t("web.milestones.progress", {
                        completed: m.completed_issues,
                        total: m.total_issues,
                      })}{" "}
                      · {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <CreateUpdateMilestoneModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => void mutate()}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        data={editingMilestone}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleting(null);
        }}
        title={t("web.milestones.delete")}
        description={t("web.milestones.delete_confirm")}
        confirmLabel={t("delete")}
        cancelLabel={t("cancel")}
        onConfirm={() => void handleDelete()}
        isSubmitting={isDeleting}
      />
    </div>
  );
}

export default observer(ProjectMilestonesPage);
