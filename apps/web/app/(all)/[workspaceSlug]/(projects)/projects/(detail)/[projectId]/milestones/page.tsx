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
import { IconButton } from "@makeplane/propel/components/icon-button";
import { Input } from "@makeplane/propel/components/input";
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { TextArea } from "@makeplane/propel/components/text-area";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { IProjectMilestone, TProjectMilestoneStatus } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PageHead } from "@/components/core/page-title";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import {
  projectMilestonesKey,
  projectMilestoneService,
  type TProjectMilestonePayload,
} from "@/services/project/project-milestone.service";
import type { Route } from "./+types/page";

const STATUS_OPTIONS: TProjectMilestoneStatus[] = ["planned", "in_progress", "completed", "cancelled"];

const STATUS_BADGE_CLASSES: Record<TProjectMilestoneStatus, string> = {
  planned: "bg-layer-3 text-secondary",
  in_progress: "bg-[#fef3c7] text-[#b45309]",
  completed: "bg-[#dcfce7] text-[#15803d]",
  cancelled: "bg-layer-3 text-tertiary line-through",
};

type EditorState = {
  id: string | null;
  name: string;
  description: string;
  target_date: string;
  status: TProjectMilestoneStatus;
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

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<IProjectMilestone | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const statusLabel = (s: TProjectMilestoneStatus) => t(`web.milestones.status_${s}`);

  const openCreate = () => setEditor({ id: null, name: "", description: "", target_date: "", status: "planned" });

  const openEdit = (m: IProjectMilestone) =>
    setEditor({
      id: m.id,
      name: m.name,
      description: m.description ?? "",
      target_date: m.target_date ?? "",
      status: m.status,
    });

  const handleSave = async () => {
    if (!editor || !editor.name.trim() || saving) return;
    setSaving(true);
    const payload: TProjectMilestonePayload = {
      name: editor.name.trim(),
      description: editor.description.trim(),
      target_date: editor.target_date ? editor.target_date : null,
      status: editor.status,
    };
    try {
      if (editor.id) {
        await projectMilestoneService.update(workspaceSlug, projectId, editor.id, payload);
      } else {
        await projectMilestoneService.create(workspaceSlug, projectId, payload);
      }
      await mutate();
      setEditor(null);
      setToast({ type: "success", title: t("toast.success"), message: t("web.milestones.save") });
    } catch {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("web.something_went_wrong_please_try_again"),
      });
    } finally {
      setSaving(false);
    }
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
        ) : (
          <div className="mx-auto flex max-w-4xl flex-col gap-4">
            {/* Inline create/edit form */}
            {editor && (
              <div className="rounded-lg border border-subtle bg-surface-2 p-4">
                <h3 className="mb-3 text-14 font-semibold text-primary">
                  {editor.id ? t("web.milestones.edit") : t("web.milestones.add")}
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-12 font-medium text-secondary">{t("web.milestones.name")}</label>
                    <Input
                      value={editor.name}
                      onChange={(e) => setEditor({ ...editor, name: e.target.value })}
                      placeholder={t("web.milestones.name_placeholder")}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-12 font-medium text-secondary">
                      {t("web.milestones.target_date")}
                    </label>
                    <Input
                      type="date"
                      value={editor.target_date}
                      onChange={(e) => setEditor({ ...editor, target_date: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-12 font-medium text-secondary">
                      {t("web.milestones.status")}
                    </label>
                    <div className="[&_button]:w-full">
                      <Select<string>
                        value={editor.status}
                        items={STATUS_OPTIONS.map((s) => ({ value: s, label: statusLabel(s) }))}
                        onValueChange={(val) => {
                          if (val) setEditor({ ...editor, status: val as TProjectMilestoneStatus });
                        }}
                      >
                        <SelectTrigger size="lg" width="fit" aria-label={t("web.milestones.status")} />
                        <SelectContent sizing="anchor-fixed">
                          <SelectList>
                            {STATUS_OPTIONS.map((s) => (
                              <SelectItem key={s} value={s} label={statusLabel(s)} />
                            ))}
                          </SelectList>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-12 font-medium text-secondary">
                      {t("web.milestones.description_label")}
                    </label>
                    <TextArea
                      rows={2}
                      value={editor.description}
                      onChange={(e) => setEditor({ ...editor, description: e.target.value })}
                      placeholder={t("web.milestones.description_placeholder")}
                    />
                  </div>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <Button
                    variant="secondary"
                    size="md"
                    label={t("cancel")}
                    onClick={() => setEditor(null)}
                    disabled={saving}
                  />
                  <Button
                    variant="primary"
                    size="md"
                    label={editor.id ? t("web.milestones.save") : t("web.milestones.create")}
                    onClick={() => void handleSave()}
                    disabled={!editor.name.trim() || saving}
                  />
                </div>
              </div>
            )}

            {/* Empty or list */}
            {!isLoading && milestones.length === 0 && !editor ? (
              <div className="mx-auto mt-12 flex max-w-md flex-col items-center text-center">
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
              <div className="divide-y divide-subtle rounded-lg border border-subtle bg-surface-1">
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

                      <div className="flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-layer-3">
                          <div
                            className="h-full rounded-full bg-[#10b981] transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="shrink-0 text-12 text-secondary tabular-nums">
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
        )}
      </div>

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
