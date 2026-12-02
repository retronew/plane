from datetime import timedelta
from unittest.mock import patch

import pytest
from django.utils import timezone

from plane.db.models import (
    Issue,
    IssueAssignee,
    Notification,
    Project,
    ProjectCategory,
    ProjectMember,
    State,
    User,
    Workspace,
    WorkspaceMember,
)
from plane.services.auto_block import auto_block_project_overdue_issues, sync_project_unblock_status


def _setup_project_env():
    lead = User.objects.create(email="lead@example.com", username="lead", is_active=True)
    assignee = User.objects.create(email="assignee@example.com", username="assignee", is_active=True)
    ws = Workspace.objects.create(name="WS", slug="ws-autoblock", owner=lead)
    WorkspaceMember.objects.create(workspace=ws, member=lead, role=20, is_active=True)
    WorkspaceMember.objects.create(workspace=ws, member=assignee, role=15, is_active=True)

    status_in_progress = ProjectCategory.objects.create(
        workspace=ws, kind="status", name="进行中", group="execution", sort_order=1
    )
    status_blocked = ProjectCategory.objects.create(
        workspace=ws, kind="status", name="阻塞中", group="monitoring", sort_order=2
    )

    project = Project.objects.create(
        workspace=ws,
        name="AutoBlockProj",
        identifier="ABP",
        project_lead=lead,
        status=status_in_progress,
        auto_block_overdue=True,
        auto_block_project_status=status_blocked,
        auto_unblock_project_status=status_in_progress,
        timezone="UTC",
        created_by=lead,
    )
    ProjectMember.objects.create(workspace=ws, project=project, member=lead, role=20, is_active=True)
    ProjectMember.objects.create(workspace=ws, project=project, member=assignee, role=15, is_active=True)

    state_todo = State.objects.create(
        workspace=ws, project=project, name="待办", group="unstarted", color="#aaa", sequence=1
    )
    state_started = State.objects.create(
        workspace=ws, project=project, name="进行中", group="started", color="#0af", sequence=2
    )
    state_blocked = State.objects.create(
        workspace=ws, project=project, name="阻塞中", group="started", icon="blocked", color="#f50", sequence=3
    )
    state_done = State.objects.create(
        workspace=ws, project=project, name="已完成", group="completed", color="#0a0", sequence=4
    )
    project.auto_block_state = state_blocked
    project.save(update_fields=["auto_block_state"])

    return {
        "lead": lead,
        "assignee": assignee,
        "ws": ws,
        "project": project,
        "status_in_progress": status_in_progress,
        "status_blocked": status_blocked,
        "state_todo": state_todo,
        "state_started": state_started,
        "state_blocked": state_blocked,
        "state_done": state_done,
    }


@pytest.mark.unit
@pytest.mark.django_db(transaction=True)
@patch("plane.services.auto_block.issue_activity.delay")
@patch("plane.services.auto_block.enqueue_feishu_notification")
def test_auto_block_single_item_notifies_and_restores(mock_feishu, mock_activity):
    env = _setup_project_env()
    yesterday = timezone.now().date() - timedelta(days=1)

    issue1 = Issue.objects.create(
        workspace=env["ws"],
        project=env["project"],
        name="Overdue 1",
        state=env["state_started"],
        target_date=yesterday - timedelta(days=1),
        created_by=env["lead"],
    )
    IssueAssignee.objects.create(workspace=env["ws"], project=env["project"], issue=issue1, assignee=env["assignee"])

    issue2 = Issue.objects.create(
        workspace=env["ws"],
        project=env["project"],
        name="Overdue 2",
        state=env["state_todo"],
        target_date=yesterday,
        created_by=env["lead"],
    )

    blocked_id = auto_block_project_overdue_issues(env["project"].id)
    assert blocked_id == issue1.id

    issue1.refresh_from_db()
    issue2.refresh_from_db()
    env["project"].refresh_from_db()
    assert issue1.state_id == env["state_blocked"].id
    assert issue2.state_id == env["state_todo"].id
    assert env["project"].status_id == env["status_blocked"].id

    # Both assignee and project lead receive in-app notifications
    notified_users = set(
        Notification.objects.filter(entity_identifier=issue1.id, sender="in_app:issue_automation:auto_blocked")
        .values_list("receiver_id", flat=True)
    )
    assert notified_users == {env["assignee"].id, env["lead"].id}
    assert mock_feishu.call_count == 2
    assert mock_activity.call_count == 1

    # Second run must NOT block issue2 while issue1 is still in blocked column
    assert auto_block_project_overdue_issues(env["project"].id) is None
    issue2.refresh_from_db()
    assert issue2.state_id == env["state_todo"].id

    # Resolving issue1 (moving out of blocked) automatically restores project status to in-progress
    issue1.state = env["state_done"]
    issue1.save(update_fields=["state", "updated_at"])
    env["project"].refresh_from_db()
    assert env["project"].status_id == env["status_in_progress"].id


@pytest.mark.unit
@pytest.mark.django_db(transaction=True)
def test_auto_block_respects_disabled_toggle_and_non_overdue():
    env = _setup_project_env()
    env["project"].auto_block_overdue = False
    env["project"].save(update_fields=["auto_block_overdue"])

    yesterday = timezone.now().date() - timedelta(days=1)
    tomorrow = timezone.now().date() + timedelta(days=1)

    overdue_issue = Issue.objects.create(
        workspace=env["ws"],
        project=env["project"],
        name="Overdue disabled",
        state=env["state_started"],
        target_date=yesterday,
        created_by=env["lead"],
    )
    assert auto_block_project_overdue_issues(env["project"].id) is None
    overdue_issue.refresh_from_db()
    assert overdue_issue.state_id == env["state_started"].id

    # Re-enable but only future target_date exists
    overdue_issue.target_date = tomorrow
    overdue_issue.save(update_fields=["target_date"])
    env["project"].auto_block_overdue = True
    env["project"].save(update_fields=["auto_block_overdue"])

    assert auto_block_project_overdue_issues(env["project"].id) is None
    assert sync_project_unblock_status(env["project"].id) is False
