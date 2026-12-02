/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useMemo, useState } from "react";
import { observer } from "mobx-react";
import useSWR from "swr";
import { Check, Flag } from "lucide-react";
import { Button } from "@makeplane/propel/components/button";
import { ExpandableSearch } from "@makeplane/propel/components/expandable-search";
import { Menu, MenuItem, MenuTrigger } from "@makeplane/propel/components/menu";
import { Button as ButtonElement } from "@makeplane/propel/elements/button";
import {
  CardLayoutOutline,
  ChevronDownOutline,
  SortAscendingOutline,
  SortDescendingOutline,
} from "@makeplane/propel/icons";
import { Breadcrumbs } from "@plane/blocks/breadcrumb";
import { ActionMenuContent } from "@plane/blocks/common";
import { ConfirmDialog } from "@plane/blocks/dialog";
import { EmptyStateDetailed } from "@plane/blocks/empty-state";
import { ModuleStatusIcon } from "@plane/blocks/icons";
import { ContentWrapper as LayoutContentWrapper, ERowVariant, Header, Row } from "@plane/blocks/layout";
import { setToast } from "@plane/blocks/toast";
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import { EIssueLayoutTypes, type IProjectMilestone, type TProjectMilestoneStatus } from "@plane/types";
import { CommonProjectBreadcrumbs } from "@/components/breadcrumbs/common";
import { useProjectCrumbProps } from "@/components/breadcrumbs/use-project-crumb-props";
import { BreadcrumbLink } from "@/components/common/breadcrumb-link";
import { FilterToggleButton } from "@/components/common/filter-toggle-button";
import { SortMenuItems, type SortDirection } from "@/components/common/sort-menu";
import { AppHeader } from "@/components/core/app-header";
import { ContentWrapper } from "@/components/core/content-wrapper";
import { ListLayout } from "@/components/core/list";
import { PageHead } from "@/components/core/page-title";
import { LayoutSelection } from "@/components/issues/issue-layouts/filters/header/layout-selection";
import { MilestoneCardItem } from "@/components/milestones/milestone-card-item";
import { MilestoneListItem } from "@/components/milestones/milestone-list-item";
import { MILESTONE_STATUS_OPTIONS } from "@/components/milestones/milestone-status-dropdown";
import { CreateUpdateMilestoneModal } from "@/components/milestones/modal";
import { CycleModuleBoardLayoutLoader } from "@/components/ui/loader/cycle-module-board-loader";
import { CycleModuleListLayoutLoader } from "@/components/ui/loader/cycle-module-list-loader";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";
import { useAppRouter } from "@/hooks/use-app-router";
import {
  projectMilestonesKey,
  projectMilestoneService,
  type TProjectMilestonePayload,
} from "@/services/project/project-milestone.service";
import type { Route } from "./+types/page";

const MILESTONE_LAYOUTS = [EIssueLayoutTypes.LIST, EIssueLayoutTypes.KANBAN];
type TSortKey = "sort_order" | "name" | "target_date" | "progress";

function ProjectMilestonesPage({ params }: Route.ComponentProps) {
  const { workspaceSlug, projectId } = params;
  const router = useAppRouter();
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
  const [statusFilter, setStatusFilter] = useState<TProjectMilestoneStatus | "all">("all");
  const [sortBy, setSortBy] = useState<TSortKey>("sort_order");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<IProjectMilestone | null>(null);
  const [deleting, setDeleting] = useState<IProjectMilestone | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const sortOptions: { value: TSortKey; label: string }[] = [
    { value: "sort_order", label: t("web.milestones.sort_manual") },
    { value: "name", label: t("web.milestones.name") },
    { value: "target_date", label: t("web.milestones.target_date") },
    { value: "progress", label: t("web.milestones.sort_progress") },
  ];
  const activeSortLabel = sortOptions.find((o) => o.value === sortBy)?.label ?? t("web.milestones.sort_manual");

  const filteredMilestones = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = milestones.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (q && !m.name.toLowerCase().includes(q) && !(m.description || "").toLowerCase().includes(q)) return false;
      return true;
    });
    const dir = sortDirection === "desc" ? -1 : 1;
    // oxlint-disable-next-line unicorn/no-array-sort
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name) * dir;
      if (sortBy === "target_date") {
        if (!a.target_date && !b.target_date) return 0;
        if (!a.target_date) return 1;
        if (!b.target_date) return -1;
        return a.target_date.localeCompare(b.target_date) * dir;
      }
      if (sortBy === "progress") {
        const pa = a.total_issues > 0 ? a.completed_issues / a.total_issues : 0;
        const pb = b.total_issues > 0 ? b.completed_issues / b.total_issues : 0;
        return (pa - pb) * dir;
      }
      return a.sort_order - b.sort_order;
    });
  }, [milestones, searchQuery, sortBy, sortDirection, statusFilter]);

  const openCreate = () => {
    setEditingMilestone(null);
    setModalOpen(true);
  };

  const openEdit = (m: IProjectMilestone) => {
    setEditingMilestone(m);
    setModalOpen(true);
  };

  const handleInlineUpdate = async (milestoneId: string, payload: Partial<TProjectMilestonePayload>) => {
    try {
      await projectMilestoneService.update(workspaceSlug, projectId, milestoneId, payload);
      await mutate();
      setToast({
        type: "success",
        title: t("toast.success"),
        message: t("web.milestones.edit"),
      });
    } catch {
      setToast({
        type: "error",
        title: t("toast.error"),
        message: t("web.something_went_wrong_please_try_again"),
      });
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

  const headerContent = (
    <Header>
      <Header.LeftItem>
        <div>
          <Breadcrumbs isLoading={loader === "init-loader"}>
            <CommonProjectBreadcrumbs workspaceSlug={workspaceSlug} projectId={projectId} {...projectCrumb} />
            <Breadcrumbs.Item
              component={
                <BreadcrumbLink
                  label={t("web.milestones.title")}
                  href={`/${workspaceSlug}/projects/${projectId}/milestones/`}
                  icon={<Flag className="h-4 w-4 text-tertiary" />}
                  isLast
                />
              }
              isLast
            />
          </Breadcrumbs>
        </div>
      </Header.LeftItem>

      <Header.RightItem className="[&_button]:rounded-lg [&_button:not(:hover):not(:active):not([aria-expanded=true])>span.border-strong]:border-subtle-1/65 [&_button>span.border-strong]:rounded-lg [&_button>span.border-strong]:shadow-none [&_button[data-variant=secondary]]:shadow-none [&_button[data-variant=secondary]:not(:hover):not(:active):not([aria-expanded=true])]:border-subtle-1/65">
        {project?.milestone_view && (
          <div className="hidden h-full items-center gap-2 self-end sm:flex">
            <ExpandableSearch
              size="md"
              aria-label={t("common.search.label")}
              placeholder={t("common.search.label")}
              clearLabel={t("common.clear")}
              value={searchQuery}
              onValueChange={(value) => setSearchQuery(value ?? "")}
            />

            <div className="shrink-0 [&>div]:w-fit">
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
            </div>

            <Menu>
              <MenuTrigger
                render={
                  <FilterToggleButton
                    size="md"
                    active={statusFilter !== "all"}
                    count={statusFilter !== "all" ? 1 : 0}
                    aria-label={t("common.filters")}
                  />
                }
              />
              <ActionMenuContent side="bottom" align="end">
                <MenuItem
                  label={t("web.milestones.filter_all")}
                  icon={
                    statusFilter === "all" ? (
                      <Check className="size-3.5 text-accent-primary" />
                    ) : (
                      <span className="size-3.5" />
                    )
                  }
                  onClick={() => setStatusFilter("all")}
                />
                {MILESTONE_STATUS_OPTIONS.map((opt) => (
                  <MenuItem
                    key={opt.value}
                    label={t(opt.i18nKey)}
                    icon={<ModuleStatusIcon status={opt.iconStatus} />}
                    trailing={statusFilter === opt.value ? <Check className="size-3.5 text-accent-primary" /> : null}
                    onClick={() => setStatusFilter(opt.value)}
                  />
                ))}
              </ActionMenuContent>
            </Menu>

            <Menu>
              <MenuTrigger render={<ButtonElement variant="secondary" size="md" stretch="auto" />}>
                {sortDirection === "asc" ? (
                  <SortAscendingOutline className="size-3" />
                ) : (
                  <SortDescendingOutline className="size-3" />
                )}
                {activeSortLabel}
                <ChevronDownOutline className="size-3" />
              </MenuTrigger>
              <ActionMenuContent side="bottom" align="end">
                <SortMenuItems
                  field={sortBy}
                  direction={sortDirection}
                  options={sortOptions}
                  directionDisabled={sortBy === "sort_order"}
                  onFieldChange={setSortBy}
                  onDirectionChange={setSortDirection}
                />
              </ActionMenuContent>
            </Menu>
          </div>
        )}

        {project?.milestone_view && canEdit && (
          <div className="flex">
            <Button variant="primary" size="md" stretch="auto" label={t("web.milestones.add")} onClick={openCreate} />
          </div>
        )}
      </Header.RightItem>
    </Header>
  );

  return (
    <>
      <PageHead title={pageTitle} />
      <AppHeader header={headerContent} />
      <ContentWrapper>
        {!project?.milestone_view ? (
          <EmptyStateDetailed
            assetKey="module"
            title={t("web.milestones.disabled_title")}
            description={t("web.milestones.disabled_description")}
            actions={
              isAdmin
                ? [
                    {
                      label: t("web.milestones.enable_action"),
                      onClick: () => {
                        router.push(`/${workspaceSlug}/settings/projects/${projectId}/features/milestones/`);
                      },
                      variant: "primary",
                    },
                  ]
                : undefined
            }
          />
        ) : isLoading ? (
          layout === EIssueLayoutTypes.LIST ? (
            <CycleModuleListLayoutLoader />
          ) : (
            <CycleModuleBoardLayoutLoader />
          )
        ) : milestones.length === 0 ? (
          <EmptyStateDetailed
            assetKey="module"
            title={t("web.milestones.empty_title")}
            description={t("web.milestones.empty_description")}
            actions={[
              {
                label: t("web.milestones.add"),
                onClick: openCreate,
                disabled: !canEdit,
                variant: "primary",
              },
            ]}
          />
        ) : filteredMilestones.length === 0 ? (
          <EmptyStateDetailed
            assetKey="search"
            title={t("common_empty_state.search.title")}
            description={t("common_empty_state.search.description")}
          />
        ) : (
          <LayoutContentWrapper variant={ERowVariant.HUGGING}>
            <div className="flex size-full justify-between">
              {layout === EIssueLayoutTypes.LIST ? (
                <ListLayout>
                  {filteredMilestones.map((m) => (
                    <MilestoneListItem
                      key={m.id}
                      milestone={m}
                      canEdit={canEdit}
                      onEdit={openEdit}
                      onDelete={setDeleting}
                      onInlineUpdate={handleInlineUpdate}
                    />
                  ))}
                </ListLayout>
              ) : (
                <Row className="3xl:grid-cols-4 vertical-scrollbar scrollbar-lg grid size-full auto-rows-max grid-cols-1 gap-4 overflow-y-auto py-page-y transition-all lg:grid-cols-2 xl:grid-cols-3">
                  {filteredMilestones.map((m) => (
                    <MilestoneCardItem
                      key={m.id}
                      milestone={m}
                      canEdit={canEdit}
                      onEdit={openEdit}
                      onDelete={setDeleting}
                      onInlineUpdate={handleInlineUpdate}
                    />
                  ))}
                </Row>
              )}
            </div>
          </LayoutContentWrapper>
        )}
      </ContentWrapper>

      <CreateUpdateMilestoneModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => void mutate()}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        data={editingMilestone}
      />

      <ConfirmDialog
        isOpen={Boolean(deleting)}
        handleClose={() => {
          if (!isDeleting) setDeleting(null);
        }}
        handleSubmit={handleDelete}
        isSubmitting={isDeleting}
        title={t("web.milestones.delete")}
        content={t("web.milestones.delete_confirm")}
      />
    </>
  );
}

export default observer(ProjectMilestonesPage);
