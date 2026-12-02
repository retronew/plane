/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { Link } from "react-router";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Calendar, Edit2, Flag, Plus, Trash2 } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { CircularProgress } from "@makeplane/propel/components/circular-progress";
import { ExpandableSearch } from "@makeplane/propel/components/expandable-search";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { LinearProgress } from "@makeplane/propel/components/linear-progress";
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from "@makeplane/propel/components/select";
import { CardLayoutOutline } from "@makeplane/propel/icons";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { Header } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { EIssueLayoutTypes, type IProjectMilestone, type TProjectMilestoneStatus } from "@plane/types";
import { renderFormattedDate } from "@plane/utils";
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";
import { useProjectCrumbProps } from "@/components/breadcrumbs/use-project-crumb-props";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { PageHead } from "@/components/core/page-title";
import { LayoutSelection } from "@/components/issues/issue-layouts/filters/header/layout-selection";
import { CreateUpdateMilestoneModal } from "@/components/milestones/modal";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { projectMilestonesKey, projectMilestoneService } from "@/services/project/project-milestone.service";
import type { Route } from "./+types/page";

const STATUS_OPTIONS: TProjectMilestoneStatus[] = ["planned", "in_progress", "completed", "cancelled"];

const STATUS_BADGE_CLASSES: Record<TProjectMilestoneStatus, string> = {
  planned: "bg-layer-3 text-secondary",
  in_progress: "bg-[#fef3c7] text-[#b45309]",
  completed: "bg-[#dcfce7] text-[#15803d]",
  cancelled: "bg-layer-3 text-tertiary line-through",
};

const MILESTONE_LAYOUTS = [EIssueLayoutTypes.LIST, EIssueLayoutTypes.KANBAN];
type TSortKey = "sort_order" | "target_date" | "name" | "progress";

function ProjectMilestonesPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const { t } = useTranslation();
  const { getProjectById, loader } = useProject();
  const { allowPermissions } = useUserPermissions();
  const projectCrumb = useProjectCrumbProps(workspaceSlug, projectId);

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

  const [layout, setLayout] = useState<EIssueLayoutTypes>(EIssueLayoutTypes.KANBAN);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<TSortKey>("sort_order");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<IProjectMilestone | null>(null);
  const [deleting, setDeleting] = useState<IProjectMilestone | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const statusLabel = (s: TProjectMilestoneStatus) => t(`web.milestones.status_${s}`);

  const filteredMilestones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = milestones.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (q && !m.name.toLowerCase().includes(q) && !(m.description || "").toLowerCase().includes(q)) return false;
      return true;
    });
    // oxlint-disable-next-line unicorn/no-array-sort
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "target_date") {
        if (!a.target_date && !b.target_date) return 0;
        if (!a.target_date) return 1;
        if (!b.target_date) return -1;
        return a.target_date.localeCompare(b.target_date);
      }
      if (sortBy === "progress") {
        const pa = a.total_issues > 0 ? a.completed_issues / a.total_issues : 0;
        const pb = b.total_issues > 0 ? b.completed_issues / b.total_issues : 0;
        return pb - pa;
      }
      return a.sort_order - b.sort_order;
    });
  }, [milestones, searchQuery, sortBy, statusFilter]);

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

      <Header>
        <Header.LeftItem>
          <Breadcrumbs isLoading={loader === "init-loader"}>
            <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} {...projectCrumb} />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={t("web.milestones.title")}
                  href={`/${workspaceSlug}/projects/${projectId}/milestones/`}
                  icon={<Flag className="size-4 text-tertiary" />}
                  isLast
                />
              }
              isLast
            />
          </Breadcrumbs>
        </Header.LeftItem>

        <Header.RightItem>
          {project?.milestone_view && (
            <div className="hidden h-full items-center gap-2 sm:flex">
              <ExpandableSearch
                size="md"
                aria-label={t("common.search.label")}
                placeholder={t("common.search.label")}
                clearLabel={t("common.clear")}
                value={searchQuery}
                onValueChange={(value) => setSearchQuery(value ?? "")}
              />

              <LayoutSelection
                layoutOverrides={{
                  [EIssueLayoutTypes.KANBAN]: {
                    label: t("project_modules.layout.board"),
                    icon: <CardLayoutOutline className="size-4" />,
                  },
                }}
                layouts={MILESTONE_LAYOUTS}
                selectedLayout={layout}
                onChange={setLayout}
              />

              <Select<string>
                value={statusFilter}
                items={[
                  { value: "all", label: t("web.milestones.filter_all") },
                  ...STATUS_OPTIONS.map((s) => ({ value: s, label: statusLabel(s) })),
                ]}
                onValueChange={(next) => {
                  if (next) setStatusFilter(next);
                }}
              >
                <SelectTrigger size="md" width="fit" aria-label={t("web.milestones.status")} />
                <SelectContent className="min-w-36">
                  <SelectList>
                    <SelectItem value="all" label={t("web.milestones.filter_all")} />
                    {STATUS_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s} label={statusLabel(s)} />
                    ))}
                  </SelectList>
                </SelectContent>
              </Select>

              <Select<string>
                value={sortBy}
                items={[
                  { value: "sort_order", label: t("web.milestones.sort_manual") },
                  { value: "target_date", label: t("web.milestones.target_date") },
                  { value: "name", label: t("web.milestones.name") },
                  { value: "progress", label: t("web.milestones.sort_progress") },
                ]}
                onValueChange={(next) => {
                  if (next) setSortBy(next as TSortKey);
                }}
              >
                <SelectTrigger size="md" width="fit" aria-label={t("web.milestones.sort_manual")} />
                <SelectContent className="min-w-36">
                  <SelectList>
                    <SelectItem value="sort_order" label={t("web.milestones.sort_manual")} />
                    <SelectItem value="target_date" label={t("web.milestones.target_date")} />
                    <SelectItem value="name" label={t("web.milestones.name")} />
                    <SelectItem value="progress" label={t("web.milestones.sort_progress")} />
                  </SelectList>
                </SelectContent>
              </Select>
            </div>
          )}

          {project?.milestone_view && canEdit && (
            <Button
              variant="primary"
              size="md"
              stretch="auto"
              icon={<Plus className="size-3.5" />}
              label={t("web.milestones.add")}
              onClick={openCreate}
            />
          )}
        </Header.RightItem>
      </Header>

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
        ) : filteredMilestones.length === 0 ? (
          <div className="mx-auto mt-16 flex max-w-md flex-col items-center text-center">
            <p className="text-13 text-secondary">{t("common.search.no_matches_found")}</p>
          </div>
        ) : layout === EIssueLayoutTypes.KANBAN ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMilestones.map((m) => {
              const pct = m.total_issues > 0 ? Math.round((m.completed_issues / m.total_issues) * 100) : 0;
              return (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-4 rounded-lg border border-subtle bg-layer-1 p-4 transition-colors hover:border-strong"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Flag className="size-4 shrink-0 text-[#d97706]" />
                        <h3 className="truncate text-14 font-semibold text-primary">{m.name}</h3>
                      </div>
                      {canEdit && (
                        <div className="flex shrink-0 items-center gap-0.5">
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

                    <div className="flex flex-wrap items-center gap-2">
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

                    {m.description && <p className="line-clamp-2 text-13 text-secondary">{m.description}</p>}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-12 text-secondary tabular-nums">
                      {t("web.milestones.progress", {
                        completed: m.completed_issues,
                        total: m.total_issues,
                      })}
                    </span>
                    <LinearProgress value={pct} size="sm" />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="divide-y divide-subtle rounded-lg border border-subtle bg-surface-1">
            {filteredMilestones.map((m) => {
              const pct = m.total_issues > 0 ? Math.round((m.completed_issues / m.total_issues) * 100) : 0;
              return (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-layer-1-hover/50"
                >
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
                    {m.description && <p className="mt-0.5 truncate text-12 text-secondary">{m.description}</p>}
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="flex items-center gap-2 text-12 text-secondary tabular-nums">
                      <CircularProgress value={pct} size="md" />
                      <span>
                        {t("web.milestones.progress", {
                          completed: m.completed_issues,
                          total: m.total_issues,
                        })}{" "}
                        · {pct}%
                      </span>
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-0.5">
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
