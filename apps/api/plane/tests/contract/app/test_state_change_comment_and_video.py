from types import SimpleNamespace
from unittest.mock import Mock

import pytest

from plane.db.models import FileAsset, Issue, IssueComment, Project, ProjectMember, State
from plane.utils.content_validator import is_comment_html_empty, validate_html_content

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


@pytest.fixture
def ctx(workspace, create_user, monkeypatch):
    from plane.app.views.issue import base
    from plane.bgtasks import issue_activities_task, webhook_task

    monkeypatch.setattr(base.issue_activity, "delay", Mock())
    monkeypatch.setattr(base.model_activity, "delay", Mock())
    monkeypatch.setattr(issue_activities_task.issue_activity, "delay", Mock())
    monkeypatch.setattr(webhook_task.model_activity, "delay", Mock())

    project = Project.objects.create(workspace=workspace, name="StateComment", identifier="STCM")
    ProjectMember.objects.create(project=project, member=create_user, role=20)
    backlog = State.objects.create(project=project, name="Backlog", color="#60646c", default=True, group="backlog")
    done = State.objects.create(project=project, name="Done", color="#46a758", group="completed")
    issue = Issue.objects.create(project=project, state=backlog, name="Task 1", created_by=create_user)
    base_url = f"/api/workspaces/{workspace.slug}/projects/{project.id}/"
    return SimpleNamespace(
        project=project,
        backlog=backlog,
        done=done,
        issue=issue,
        base=base_url,
        user=create_user,
        workspace=workspace,
    )


def test_project_require_comment_on_state_change_toggle_and_enforcement(session_client, ctx):
    assert ctx.project.require_comment_on_state_change is False

    # Enable via project PATCH
    res = session_client.patch(
        ctx.base,
        {"require_comment_on_state_change": True},
        format="json",
    )
    assert res.status_code == 200
    assert res.data["require_comment_on_state_change"] is True
    ctx.project.refresh_from_db()
    assert ctx.project.require_comment_on_state_change is True

    issue_url = f"{ctx.base}issues/{ctx.issue.id}/"

    # Changing name (not state) succeeds without comment
    res = session_client.patch(issue_url, {"name": "Task 1 Updated"}, format="json")
    assert res.status_code == 204

    # Changing state without comment fails with STATE_CHANGE_COMMENT_REQUIRED
    res = session_client.patch(issue_url, {"state_id": str(ctx.done.id)}, format="json")
    assert res.status_code == 400
    assert "STATE_CHANGE_COMMENT_REQUIRED" in str(res.data)
    ctx.issue.refresh_from_db()
    assert ctx.issue.state_id == ctx.backlog.id

    # Changing state with empty HTML fails
    res = session_client.patch(
        issue_url,
        {"state_id": str(ctx.done.id), "state_change_comment_html": "<p>   </p>"},
        format="json",
    )
    assert res.status_code == 400
    assert "STATE_CHANGE_COMMENT_REQUIRED" in str(res.data)

    # Changing state with valid comment succeeds and creates IssueComment atomically
    res = session_client.patch(
        issue_url,
        {
            "state_id": str(ctx.done.id),
            "state_change_comment_html": "<p>Fixed and verified</p>",
        },
        format="json",
    )
    assert res.status_code == 204
    ctx.issue.refresh_from_db()
    assert ctx.issue.state_id == ctx.done.id
    comments = list(IssueComment.objects.filter(issue=ctx.issue))
    assert len(comments) == 1
    assert "Fixed and verified" in comments[0].comment_html

    # Changing state with video-only comment also succeeds
    res = session_client.patch(
        issue_url,
        {
            "state_id": str(ctx.backlog.id),
            "state_change_comment_html": '<video-component src="00000000-0000-0000-0000-000000000001" name="demo.mp4"></video-component>',
        },
        format="json",
    )
    assert res.status_code == 204
    ctx.issue.refresh_from_db()
    assert ctx.issue.state_id == ctx.backlog.id
    assert IssueComment.objects.filter(issue=ctx.issue).count() == 2


def test_video_component_html_sanitization_and_empty_check():
    raw = '<p></p><video-component src="asset-123" name="clip.mp4" id="v1" onerror="alert(1)"></video-component>'
    is_valid, err, clean = validate_html_content(raw)
    assert is_valid is True
    assert err is None
    assert "<video-component" in clean
    assert 'src="asset-123"' in clean
    assert "onerror" not in clean
    assert is_comment_html_empty(clean) is False
    assert is_comment_html_empty("<p>  </p>") is True


def test_comment_video_asset_upload_allowed_and_cover_rejected(session_client, ctx, monkeypatch):
    from plane.settings.storage import S3Storage

    monkeypatch.setattr(
        S3Storage,
        "generate_presigned_post",
        lambda self, **kwargs: {"url": "http://minio/uploads", "fields": {"key": kwargs["object_name"]}},
    )

    asset_url = f"/api/assets/v2/workspaces/{ctx.workspace.slug}/projects/{ctx.project.id}/"

    # Allowed for COMMENT_DESCRIPTION
    res = session_client.post(
        asset_url,
        {
            "name": "demo.mp4",
            "type": "video/mp4",
            "size": 102400,
            "entity_type": FileAsset.EntityTypeContext.COMMENT_DESCRIPTION,
        },
        format="json",
    )
    assert res.status_code == 200
    assert res.data["asset_id"]

    # Rejected for PROJECT_COVER
    res = session_client.post(
        asset_url,
        {
            "name": "demo.mp4",
            "type": "video/mp4",
            "size": 102400,
            "entity_type": FileAsset.EntityTypeContext.PROJECT_COVER,
        },
        format="json",
    )
    assert res.status_code == 400
