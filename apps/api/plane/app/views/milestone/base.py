# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response

from plane.app.permissions import ROLE, allow_permission
from plane.app.serializers.milestone import ProjectMilestoneSerializer
from plane.app.views.base import BaseViewSet
from plane.db.models import Project, ProjectMilestone


def _annotated_milestones_queryset(slug, project_id):
    active_issue_q = Q(
        milestone_issues__deleted_at__isnull=True,
        milestone_issues__archived_at__isnull=True,
        milestone_issues__is_draft=False,
    )
    return (
        ProjectMilestone.objects.filter(
            workspace__slug=slug,
            project_id=project_id,
            deleted_at__isnull=True,
        )
        .annotate(
            total_issues=Count("milestone_issues", filter=active_issue_q, distinct=True),
            completed_issues=Count(
                "milestone_issues",
                filter=active_issue_q & Q(milestone_issues__state__group="completed"),
                distinct=True,
            ),
            cancelled_issues=Count(
                "milestone_issues",
                filter=active_issue_q & Q(milestone_issues__state__group="cancelled"),
                distinct=True,
            ),
            started_issues=Count(
                "milestone_issues",
                filter=active_issue_q & Q(milestone_issues__state__group="started"),
                distinct=True,
            ),
            unstarted_issues=Count(
                "milestone_issues",
                filter=active_issue_q & Q(milestone_issues__state__group="unstarted"),
                distinct=True,
            ),
            backlog_issues=Count(
                "milestone_issues",
                filter=active_issue_q & Q(milestone_issues__state__group="backlog"),
                distinct=True,
            ),
        )
        .order_by("sort_order", "target_date", "created_at")
    )


class ProjectMilestoneViewSet(BaseViewSet):
    serializer_class = ProjectMilestoneSerializer
    model = ProjectMilestone

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def list(self, request, slug, project_id):
        milestones = _annotated_milestones_queryset(slug, project_id)
        serializer = ProjectMilestoneSerializer(milestones, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER, ROLE.GUEST])
    def retrieve(self, request, slug, project_id, pk):
        milestone = _annotated_milestones_queryset(slug, project_id).filter(pk=pk).first()
        if milestone is None:
            return Response({"error": "Milestone not found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = ProjectMilestoneSerializer(milestone)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def create(self, request, slug, project_id):
        project = Project.objects.filter(pk=project_id, workspace__slug=slug).first()
        if project is None:
            return Response({"error": "Project not found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = ProjectMilestoneSerializer(data=request.data, context={"project_id": project_id})
        if serializer.is_valid():
            milestone = serializer.save(project_id=project_id, workspace_id=project.workspace_id)
            annotated = _annotated_milestones_queryset(slug, project_id).get(pk=milestone.pk)
            return Response(ProjectMilestoneSerializer(annotated).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def partial_update(self, request, slug, project_id, pk):
        milestone = ProjectMilestone.objects.filter(
            pk=pk, workspace__slug=slug, project_id=project_id, deleted_at__isnull=True
        ).first()
        if milestone is None:
            return Response({"error": "Milestone not found"}, status=status.HTTP_404_NOT_FOUND)
        serializer = ProjectMilestoneSerializer(
            milestone, data=request.data, partial=True, context={"project_id": project_id}
        )
        if serializer.is_valid():
            serializer.save()
            annotated = _annotated_milestones_queryset(slug, project_id).get(pk=milestone.pk)
            return Response(ProjectMilestoneSerializer(annotated).data, status=status.HTTP_200_OK)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    @allow_permission([ROLE.ADMIN, ROLE.MEMBER])
    def destroy(self, request, slug, project_id, pk):
        milestone = ProjectMilestone.objects.filter(
            pk=pk, workspace__slug=slug, project_id=project_id, deleted_at__isnull=True
        ).first()
        if milestone is None:
            return Response({"error": "Milestone not found"}, status=status.HTTP_404_NOT_FOUND)
        # Detach linked issues on soft-delete so no dangling milestone references remain
        milestone.milestone_issues.update(milestone=None)
        milestone.deleted_at = timezone.now()
        milestone.save(update_fields=["deleted_at", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)
