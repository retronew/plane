# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.urls import path
from plane.app.views.bootstrap import (
    AppBootstrapEndpoint,
    ProjectBootstrapEndpoint,
    WorkItemBootstrapEndpoint,
    WorkspaceBootstrapEndpoint,
    WorkspaceHomeBootstrapEndpoint,
    WorkspaceViewBootstrapEndpoint,
)
from plane.app.views.workspace_sync import (
    WorkspaceSyncAccessEndpoint,
    WorkspaceSyncChangesEndpoint,
    WorkspaceSyncEntitiesEndpoint,
)

from .analytic import urlpatterns as analytic_urls
from .api import urlpatterns as api_urls
from .asset import urlpatterns as asset_urls
from .cycle import urlpatterns as cycle_urls
from .estimate import urlpatterns as estimate_urls
from .external import urlpatterns as external_urls
from .intake import urlpatterns as intake_urls
from .issue import urlpatterns as issue_urls
from .module import urlpatterns as module_urls
from .milestone import urlpatterns as milestone_urls
from .notification import urlpatterns as notification_urls
from .page import urlpatterns as page_urls
from .project import urlpatterns as project_urls
from .search import urlpatterns as search_urls
from .state import urlpatterns as state_urls
from .user import urlpatterns as user_urls
from .views import urlpatterns as view_urls
from .webhook import urlpatterns as webhook_urls
from .workspace import urlpatterns as workspace_urls
from .timezone import urlpatterns as timezone_urls
from .exporter import urlpatterns as exporter_urls
from .workflow import urlpatterns as workflow_urls

urlpatterns = [
    path("bootstrap/", AppBootstrapEndpoint.as_view(), name="app-bootstrap"),
    path("workspaces/<str:slug>/bootstrap/", WorkspaceBootstrapEndpoint.as_view(), name="workspace-bootstrap"),
    path(
        "workspaces/<str:slug>/home-bootstrap/",
        WorkspaceHomeBootstrapEndpoint.as_view(),
        name="workspace-home-bootstrap",
    ),
    path(
        "workspaces/<str:slug>/work-items/<str:identifier>/bootstrap/",
        WorkItemBootstrapEndpoint.as_view(),
        name="work-item-bootstrap",
    ),
    path(
        "workspaces/<str:slug>/view-bootstrap/",
        WorkspaceViewBootstrapEndpoint.as_view(),
        name="workspace-view-bootstrap",
    ),
    path(
        "workspaces/<str:slug>/projects/<uuid:project_id>/bootstrap/",
        ProjectBootstrapEndpoint.as_view(),
        name="project-bootstrap",
    ),
    path("workspaces/<str:slug>/sync/changes/", WorkspaceSyncChangesEndpoint.as_view(), name="workspace-sync-changes"),
    path(
        "workspaces/<str:slug>/sync/entities/", WorkspaceSyncEntitiesEndpoint.as_view(), name="workspace-sync-entities"
    ),
    path("workspaces/<str:slug>/sync/access/", WorkspaceSyncAccessEndpoint.as_view(), name="workspace-sync-access"),
    *analytic_urls,
    *asset_urls,
    *cycle_urls,
    *estimate_urls,
    *external_urls,
    *intake_urls,
    *issue_urls,
    *module_urls,
    *milestone_urls,
    *notification_urls,
    *page_urls,
    *project_urls,
    *search_urls,
    *state_urls,
    *user_urls,
    *view_urls,
    *workspace_urls,
    *api_urls,
    *webhook_urls,
    *timezone_urls,
    *exporter_urls,
    *workflow_urls,
]
