# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from rest_framework import serializers

from plane.db.models import ProjectMilestone

from .base import BaseSerializer


class ProjectMilestoneSerializer(BaseSerializer):
    total_issues = serializers.IntegerField(read_only=True, default=0)
    completed_issues = serializers.IntegerField(read_only=True, default=0)
    cancelled_issues = serializers.IntegerField(read_only=True, default=0)
    started_issues = serializers.IntegerField(read_only=True, default=0)
    unstarted_issues = serializers.IntegerField(read_only=True, default=0)
    backlog_issues = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = ProjectMilestone
        fields = [
            "id",
            "project_id",
            "workspace_id",
            "name",
            "description",
            "target_date",
            "status",
            "color",
            "sort_order",
            "created_at",
            "updated_at",
            "created_by",
            "updated_by",
            "total_issues",
            "completed_issues",
            "cancelled_issues",
            "started_issues",
            "unstarted_issues",
            "backlog_issues",
        ]
        read_only_fields = [
            "id",
            "project_id",
            "workspace_id",
            "created_at",
            "updated_at",
            "created_by",
            "updated_by",
        ]

    def validate_color(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            return "#f59e0b"
        if not cleaned.startswith("#") or len(cleaned) not in (4, 7):
            raise serializers.ValidationError("Color must be a valid hex value (e.g. #f59e0b).")
        return cleaned

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError("Milestone name cannot be empty.")
        project_id = self.context.get("project_id")
        if project_id:
            qs = ProjectMilestone.objects.filter(project_id=project_id, name=cleaned, deleted_at__isnull=True)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError("A milestone with this name already exists in this project.")
        return cleaned
