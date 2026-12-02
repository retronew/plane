# Copyright (c) 2023-present Plane Software, Inc. and contributors
# SPDX-License-Identifier: AGPL-3.0-only
# See the LICENSE file for details.

import json
import logging
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.contrib.auth.models import AnonymousUser
from django.db import transaction
from django.db.models import Q
from django.db.models.signals import post_delete, post_save
from django.utils import timezone
from rest_framework.exceptions import APIException

from plane.bgtasks.issue_activities_task import issue_activity
from plane.db.models import (
    Issue,
    IssueAssignee,
    Notification,
    Project,
    ProjectCategory,
    ProjectMember,
    State,
    WorkspaceMember,
)
from plane.utils.feishu import enqueue_feishu_notification
from plane.utils.workflow import finish_workflow_write, prepare_workflow_write, verify_workflow_write

logger = logging.getLogger(__name__)


def _project_today(project, now):
    try:
        tz = ZoneInfo(project.timezone or "UTC")
    except ZoneInfoNotFoundError:
        tz = ZoneInfo("UTC")
    return now.astimezone(tz).date()


def resolve_blocked_issue_state(project):
    """Return the configured or inferred blocked work-item state for a project."""
    if project.auto_block_state_id:
        state = State.objects.filter(
            pk=project.auto_block_state_id,
            project_id=project.id,
            deleted_at__isnull=True,
        ).first()
        if state is not None:
            return state
    return (
        State.objects.filter(project_id=project.id, deleted_at__isnull=True)
        .filter(Q(icon="blocked") | Q(name__icontains="阻塞") | Q(name__icontains="blocked"))
        .order_by("sequence", "created_at")
        .first()
    )


def resolve_blocked_project_status(project):
    """Return the configured or inferred blocked project status in the workspace."""
    if project.auto_block_project_status_id:
        category = ProjectCategory.objects.filter(
            pk=project.auto_block_project_status_id,
            workspace_id=project.workspace_id,
            kind="status",
            deleted_at__isnull=True,
        ).first()
        if category is not None:
            return category
    return (
        ProjectCategory.objects.filter(
            workspace_id=project.workspace_id,
            kind="status",
            deleted_at__isnull=True,
        )
        .filter(Q(name__icontains="阻塞") | Q(name__icontains="blocked"))
        .order_by("sort_order", "created_at")
        .first()
    )


def resolve_in_progress_project_status(project):
    """Return the configured or inferred in-progress project status in the workspace."""
    if project.auto_unblock_project_status_id:
        category = ProjectCategory.objects.filter(
            pk=project.auto_unblock_project_status_id,
            workspace_id=project.workspace_id,
            kind="status",
            deleted_at__isnull=True,
        ).first()
        if category is not None:
            return category
    qs = ProjectCategory.objects.filter(
        workspace_id=project.workspace_id,
        kind="status",
        deleted_at__isnull=True,
    )
    named = (
        qs.filter(Q(name__icontains="进行中") | Q(name__icontains="in progress"))
        .order_by("sort_order", "created_at")
        .first()
    )
    if named is not None:
        return named
    return qs.filter(group="execution").order_by("sort_order", "created_at").first()


def _active_project_member_ids(project):
    return set(
        ProjectMember.objects.filter(
            project_id=project.id,
            is_active=True,
            member__is_active=True,
            member__is_bot=False,
            member_id__in=WorkspaceMember.objects.filter(
                workspace_id=project.workspace_id, is_active=True
            ).values("member_id"),
        ).values_list("member_id", flat=True)
    )


def _notify_auto_blocked(project, issue, blocked_state):
    """Notify issue assignees and project lead (deduplicated) via in-app & Feishu."""
    active_ids = _active_project_member_ids(project)
    assignee_ids = set(
        IssueAssignee.objects.filter(issue_id=issue.id).values_list("assignee_id", flat=True)
    )
    recipient_ids = set(assignee_ids)
    if project.project_lead_id:
        recipient_ids.add(project.project_lead_id)
    recipient_ids &= active_ids
    if not recipient_ids:
        return 0

    target_date_str = issue.target_date.isoformat() if issue.target_date else ""
    created_count = 0
    for user_id in recipient_ids:
        try:
            Notification.objects.create(
                workspace_id=project.workspace_id,
                project_id=project.id,
                receiver_id=user_id,
                triggered_by=None,
                entity_name="issue",
                entity_identifier=issue.id,
                sender="in_app:issue_automation:auto_blocked",
                title=issue.name,
                data={
                    "issue": {
                        "id": str(issue.id),
                        "name": issue.name,
                        "identifier": project.identifier,
                        "sequence_id": issue.sequence_id,
                        "state_name": blocked_state.name,
                        "state_group": blocked_state.group,
                    },
                    "issue_activity": {
                        "id": str(issue.id),
                        "field": "auto_blocked",
                        "verb": "blocked",
                        "new_value": target_date_str,
                        "old_value": None,
                    },
                },
            )
            created_count += 1
        except Exception:
            logger.exception("auto_block_in_app_notification_failed issue_id=%s user_id=%s", issue.id, user_id)

        try:
            enqueue_feishu_notification(
                event_key=f"auto-blocked:{issue.id}:{target_date_str}:{user_id}",
                user_id=user_id,
                kind="due_reminder",
                title=f"工作项逾期已自动阻塞: {issue.name}",
                body=f"截止日期 {target_date_str} 已逾期，工作项及项目状态已同步转为「{blocked_state.name}」。",
                workspace_id=project.workspace_id,
                project_id=project.id,
                issue_id=issue.id,
            )
        except Exception:
            logger.exception("auto_block_feishu_notification_failed issue_id=%s user_id=%s", issue.id, user_id)

    return created_count


def sync_project_unblock_status(project_id):
    """Restore project status to in-progress when blocked work items drop to 0."""
    project = (
        Project.objects.filter(
            pk=project_id,
            auto_block_overdue=True,
            archived_at__isnull=True,
            deleted_at__isnull=True,
        )
        .select_related("auto_block_state", "auto_block_project_status", "auto_unblock_project_status")
        .first()
    )
    if project is None:
        return False

    blocked_state = resolve_blocked_issue_state(project)
    blocked_project_status = resolve_blocked_project_status(project)
    in_progress_status = resolve_in_progress_project_status(project)
    if not blocked_state or not blocked_project_status or not in_progress_status:
        return False
    if project.status_id != blocked_project_status.id or blocked_project_status.id == in_progress_status.id:
        return False

    has_blocked = Issue.issue_objects.filter(
        project_id=project.id,
        archived_at__isnull=True,
        state_id=blocked_state.id,
    ).exists()
    if has_blocked:
        return False

    with transaction.atomic():
        locked_project = Project.objects.select_for_update().filter(pk=project.id).first()
        if (
            locked_project is None
            or not locked_project.auto_block_overdue
            or locked_project.status_id != blocked_project_status.id
        ):
            return False
        if Issue.issue_objects.filter(
            project_id=locked_project.id,
            archived_at__isnull=True,
            state_id=blocked_state.id,
        ).exists():
            return False
        locked_project.status = in_progress_status
        locked_project.save(update_fields=["status", "updated_at"])
        return True


def auto_block_project_overdue_issues(project_id, now=None):
    """Auto-block at most one overdue unstarted/started issue per project and sync project status."""
    now = now or timezone.now()
    project = (
        Project.objects.filter(
            pk=project_id,
            auto_block_overdue=True,
            archived_at__isnull=True,
            deleted_at__isnull=True,
        )
        .select_related("auto_block_state", "auto_block_project_status", "auto_unblock_project_status")
        .first()
    )
    if project is None:
        return None

    blocked_state = resolve_blocked_issue_state(project)
    if blocked_state is None:
        return None

    # Rule: at most 1 work item in the blocked column per project.
    if Issue.issue_objects.filter(
        project_id=project.id,
        archived_at__isnull=True,
        state_id=blocked_state.id,
    ).exists():
        return None

    # Safety net: if blocked column is empty while project is still in blocked status, restore it first.
    sync_project_unblock_status(project.id)

    today = _project_today(project, now)
    candidate = (
        Issue.issue_objects.filter(
            project_id=project.id,
            archived_at__isnull=True,
            target_date__lt=today,
            state__group__in=["backlog", "unstarted", "started"],
        )
        .exclude(state_id=blocked_state.id)
        .filter(
            Q(issue_intake__status=1)
            | Q(issue_intake__status=-1)
            | Q(issue_intake__status=2)
            | Q(issue_intake__isnull=True)
        )
        .select_related("state")
        .order_by("target_date", "created_at")
        .first()
    )
    if candidate is None:
        return None

    blocked_project_status = resolve_blocked_project_status(project)
    actor = AnonymousUser()
    attrs = {"state": blocked_state}
    try:
        prepared = prepare_workflow_write(project.id, attrs, candidate, actor=actor)
        with transaction.atomic():
            locked_project = Project.objects.select_for_update().get(pk=project.id)
            if not locked_project.auto_block_overdue or locked_project.archived_at is not None:
                return None
            if Issue.issue_objects.filter(
                project_id=locked_project.id,
                archived_at__isnull=True,
                state_id=blocked_state.id,
            ).exists():
                return None

            locked_issue = (
                Issue.issue_objects.select_for_update(of=("self",))
                .filter(
                    pk=candidate.pk,
                    archived_at__isnull=True,
                    target_date__lt=today,
                    state__group__in=["backlog", "unstarted", "started"],
                )
                .exclude(state_id=blocked_state.id)
                .first()
            )
            if locked_issue is None:
                return None

            old_state_id = str(locked_issue.state_id) if locked_issue.state_id else None
            verify_workflow_write(prepared, locked_issue, actor=actor)
            locked_issue.state = attrs["state"]
            locked_issue.save(update_fields=["state", "updated_at"])
            finish_workflow_write(prepared, locked_issue, actor=actor)

            if blocked_project_status and locked_project.status_id != blocked_project_status.id:
                locked_project.status = blocked_project_status
                locked_project.save(update_fields=["status", "updated_at"])

            actor_id = str(locked_project.created_by_id) if locked_project.created_by_id else None
            transaction.on_commit(
                lambda issue_id=locked_issue.id,
                proj_id=locked_project.id,
                new_state_id=str(blocked_state.id),
                prev_state_id=old_state_id,
                act_id=actor_id: issue_activity.delay(
                    type="issue.activity.updated",
                    requested_data=json.dumps({"state": new_state_id, "automation": True}),
                    actor_id=act_id,
                    issue_id=issue_id,
                    project_id=proj_id,
                    current_instance=json.dumps({"state": prev_state_id}),
                    subscriber=False,
                    epoch=int(timezone.now().timestamp()),
                    notification=False,
                )
            )
            transaction.on_commit(
                lambda proj=locked_project, iss=locked_issue, st=blocked_state: _notify_auto_blocked(proj, iss, st)
            )
            return locked_issue.id
    except APIException:
        return None


def _on_issue_changed(sender, instance, **kwargs):
    project_id = getattr(instance, "project_id", None)
    if not project_id:
        return
    transaction.on_commit(lambda pid=project_id: sync_project_unblock_status(pid))


def register_auto_block_signals():
    post_save.connect(_on_issue_changed, sender=Issue, dispatch_uid="auto-block-issue-save", weak=False)
    post_delete.connect(_on_issue_changed, sender=Issue, dispatch_uid="auto-block-issue-delete", weak=False)
