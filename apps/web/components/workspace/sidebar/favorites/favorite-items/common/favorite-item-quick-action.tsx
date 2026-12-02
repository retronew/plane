import { ActionMenuContent as MenuContent, FavoriteStarIcon } from "@plane/blocks/common";
/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { Flag } from "lucide-react";
import { observer } from "mobx-react";
import { useParams, useRouter } from "next/navigation";
import { Icon } from "@makeplane/propel/components/icon";
import { Menu, MenuItem, MenuSeparator, MenuTrigger } from "@makeplane/propel/components/menu";
import {
  CyclesOutline,
  IntakeOutline,
  ModuleOutline,
  MoreHorizontalOutline,
  OverviewOutline,
  PagesOutline,
  SettingsOutline,
  ViewsOutline,
  WorkItemsOutline,
} from "@makeplane/propel/icons";
// plane imports
import { EUserPermissions, EUserPermissionsLevel } from "@plane/constants";
import { useTranslation } from "@plane/i18n";
import type { IFavorite } from "@plane/types";
// helpers
import { cn } from "@plane/utils";
import { SIDEBAR_ROW_ACTIONS_CLASS_NAME } from "@/components/sidebar/sidebar-navigation";
import { useProject } from "@/hooks/store/use-project";
import { useUserPermissions } from "@/hooks/store/user";

type Props = {
  ref: React.MutableRefObject<HTMLDivElement | null>;
  isMenuActive: boolean;
  favorite: IFavorite;
  onChange: (value: boolean) => void;
  handleRemoveFromFavorites: (favorite: IFavorite) => void;
};

export const FavoriteItemQuickAction = observer(function FavoriteItemQuickAction(props: Props) {
  const { ref, isMenuActive, onChange, handleRemoveFromFavorites, favorite } = props;
  // translation
  const { t } = useTranslation();
  const router = useRouter();
  const { workspaceSlug } = useParams();
  const { getPartialProjectById } = useProject();
  const { allowPermissions } = useUserPermissions();

  const slug = typeof workspaceSlug === "string" ? workspaceSlug : undefined;
  const projectId = favorite.entity_type === "project" ? favorite.entity_identifier : undefined;
  const project = projectId ? getPartialProjectById(projectId) : undefined;

  const canViewMemberNav =
    slug && projectId
      ? allowPermissions(
          [EUserPermissions.ADMIN, EUserPermissions.MEMBER],
          EUserPermissionsLevel.PROJECT,
          slug,
          projectId
        )
      : false;
  const canViewGuestNav =
    slug && projectId
      ? allowPermissions(
          [EUserPermissions.ADMIN, EUserPermissions.MEMBER, EUserPermissions.GUEST],
          EUserPermissionsLevel.PROJECT,
          slug,
          projectId
        )
      : false;
  const canOpenSettings = canViewGuestNav;

  const projectNavItems =
    slug && projectId && project
      ? [
          {
            key: "overview",
            label: t("common.overview"),
            href: `/${slug}/projects/${projectId}/overview`,
            icon: OverviewOutline,
            show: canViewGuestNav,
          },
          {
            key: "work_items",
            label: t("sidebar.work_items"),
            href: `/${slug}/projects/${projectId}/issues`,
            icon: WorkItemsOutline,
            show: canViewGuestNav,
          },
          {
            key: "cycles",
            label: t("sidebar.cycles"),
            href: `/${slug}/projects/${projectId}/cycles`,
            icon: CyclesOutline,
            show: Boolean(project.cycle_view) && canViewMemberNav,
          },
          {
            key: "modules",
            label: t("sidebar.modules"),
            href: `/${slug}/projects/${projectId}/modules`,
            icon: ModuleOutline,
            show: Boolean(project.module_view) && canViewMemberNav,
          },
          {
            key: "milestones",
            label: t("sidebar.milestones"),
            href: `/${slug}/projects/${projectId}/milestones`,
            icon: Flag,
            show: Boolean(project.milestone_view) && canViewGuestNav,
          },
          {
            key: "views",
            label: t("sidebar.views"),
            href: `/${slug}/projects/${projectId}/views`,
            icon: ViewsOutline,
            show: Boolean(project.issue_views_view) && canViewGuestNav,
          },
          {
            key: "pages",
            label: t("sidebar.pages"),
            href: `/${slug}/projects/${projectId}/pages`,
            icon: PagesOutline,
            show: Boolean(project.page_view) && canViewGuestNav,
          },
          {
            key: "intake",
            label: t("sidebar.intake"),
            href: `/${slug}/projects/${projectId}/intake`,
            icon: IntakeOutline,
            show: Boolean(project.intake_view) && canViewGuestNav,
          },
        ].filter((item) => item.show)
      : [];

  return (
    <div
      ref={ref}
      className={cn(SIDEBAR_ROW_ACTIONS_CLASS_NAME, {
        flex: isMenuActive,
      })}
    >
      <Menu onOpenChange={onChange}>
        <MenuTrigger
          render={
            <button
              type="button"
              className="grid place-items-center rounded-sm p-0.5 text-placeholder hover:bg-layer-1"
              aria-label={t("aria_labels.projects_sidebar.toggle_quick_actions_menu")}
            >
              <MoreHorizontalOutline className="size-4" />
            </button>
          }
        />
        <MenuContent side="bottom" align="start">
          {projectNavItems.map((item) => (
            <MenuItem
              key={item.key}
              icon={<Icon icon={item.icon} />}
              label={item.label}
              onClick={() => router.push(item.href)}
            />
          ))}
          {slug && projectId && project && canOpenSettings && (
            <>
              {projectNavItems.length > 0 && <MenuSeparator />}
              <MenuItem
                icon={<Icon icon={SettingsOutline} />}
                label={t("settings")}
                onClick={() => router.push(`/${slug}/settings/projects/${projectId}/`)}
              />
            </>
          )}
          {projectNavItems.length > 0 && <MenuSeparator />}
          <MenuItem
            icon={<Icon icon={<FavoriteStarIcon selected />} />}
            label={t("remove_from_favorites")}
            onClick={() => handleRemoveFromFavorites(favorite)}
          />
        </MenuContent>
      </Menu>
    </div>
  );
});
