# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

from django.db import models
from django.db.models import Q

from .project import ProjectBaseModel


class ProjectMilestone(ProjectBaseModel):
    class Status(models.TextChoices):
        PLANNED = "planned", "Planned"
        IN_PROGRESS = "in_progress", "In Progress"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    name = models.CharField(max_length=255, verbose_name="Milestone Name")
    description = models.TextField(blank=True, default="", verbose_name="Milestone Description")
    target_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PLANNED)
    color = models.CharField(max_length=16, default="#f59e0b", blank=True)
    sort_order = models.FloatField(default=65535)

    class Meta:
        verbose_name = "Project Milestone"
        verbose_name_plural = "Project Milestones"
        db_table = "project_milestones"
        ordering = ("sort_order", "target_date", "created_at")
        constraints = [
            models.UniqueConstraint(
                fields=["name", "project"],
                condition=Q(deleted_at__isnull=True),
                name="project_milestone_unique_name_project_when_deleted_at_null",
            )
        ]

    def __str__(self):
        return f"{self.name} <{self.project.name}>"
