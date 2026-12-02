import pytest

from plane.db.models import Issue, Project, ProjectMember, State

pytestmark = [pytest.mark.contract, pytest.mark.django_db]


def test_issue_is_milestone_create_patch_and_list(session_client, workspace, create_user):
    project = Project.objects.create(workspace=workspace, name="Milestone", identifier="MILE")
    ProjectMember.objects.create(project=project, member=create_user, role=20)
    state = State.objects.create(project=project, name="Todo", group="unstarted", default=True)
    base_url = f"/api/workspaces/{workspace.slug}/projects/{project.pk}/issues/"

    created = session_client.post(
        base_url,
        {"name": "Key delivery", "state_id": str(state.pk)},
        format="json",
    )
    assert created.status_code == 201, created.data
    issue_id = created.data["id"]
    assert created.data["is_milestone"] is False

    patched = session_client.patch(f"{base_url}{issue_id}/", {"is_milestone": True}, format="json")
    assert patched.status_code == 204, patched.data
    assert Issue.objects.get(pk=issue_id).is_milestone is True

    detail = session_client.get(f"{base_url}{issue_id}/")
    assert detail.status_code == 200
    assert detail.data["is_milestone"] is True

    listed = session_client.get(base_url)
    assert listed.status_code == 200
    items = listed.data.get("results", listed.data)
    match = next(item for item in items if str(item["id"]) == str(issue_id))
    assert match["is_milestone"] is True

    unmarked = session_client.patch(f"{base_url}{issue_id}/", {"is_milestone": False}, format="json")
    assert unmarked.status_code == 204
    assert Issue.objects.get(pk=issue_id).is_milestone is False
