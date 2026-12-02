import pytest
from rest_framework.test import APIClient

from plane.db.models import Issue, Project, ProjectMember, ProjectMilestone, State, User, Workspace, WorkspaceMember
from plane.utils.filters.filterset import IssueFilterSet


@pytest.mark.unit
@pytest.mark.django_db
def test_project_milestone_crud_progress_and_filtering():
    user = User.objects.create(email="ms@example.com", username="msuser", is_active=True)
    ws = Workspace.objects.create(name="WS", slug="ws-ms", owner=user)
    WorkspaceMember.objects.create(workspace=ws, member=user, role=20, is_active=True)
    project = Project.objects.create(workspace=ws, name="MSProj", identifier="MSP", created_by=user)
    assert project.milestone_view is False  # disabled by default

    ProjectMember.objects.create(workspace=ws, project=project, member=user, role=20, is_active=True)
    state_todo = State.objects.create(workspace=ws, project=project, name="Todo", group="unstarted", color="#aaa")
    state_done = State.objects.create(workspace=ws, project=project, name="Done", group="completed", color="#0a0")

    client = APIClient()
    client.force_authenticate(user=user)
    base_url = f"/api/workspaces/{ws.slug}/projects/{project.id}/milestones/"

    # Create milestone
    create_res = client.post(
        base_url,
        {"name": "M1 Alpha", "description": "Initial launch", "target_date": "2026-12-31", "status": "in_progress"},
        format="json",
    )
    assert create_res.status_code == 201
    ms_id = create_res.data["id"]
    assert create_res.data["total_issues"] == 0

    # Link issues to milestone
    i1 = Issue.objects.create(
        workspace=ws, project=project, name="Task 1", state=state_done, milestone_id=ms_id, created_by=user
    )
    i2 = Issue.objects.create(
        workspace=ws, project=project, name="Task 2", state=state_todo, milestone_id=ms_id, created_by=user
    )
    Issue.objects.create(workspace=ws, project=project, name="Other", state=state_todo, created_by=user)

    # List returns annotated progress counts
    list_res = client.get(base_url)
    assert list_res.status_code == 200
    assert len(list_res.data) == 1
    assert list_res.data[0]["total_issues"] == 2
    assert list_res.data[0]["completed_issues"] == 1
    assert list_res.data[0]["unstarted_issues"] == 1

    # Filter issues by milestone_id
    filtered = set(
        IssueFilterSet({"milestone_id": str(ms_id)}, queryset=Issue.objects.filter(project=project)).qs.values_list(
            "id", flat=True
        )
    )
    assert filtered == {i1.id, i2.id}

    # Update milestone status & custom color
    assert list_res.data[0]["color"] == "#f59e0b"
    patch_res = client.patch(f"{base_url}{ms_id}/", {"status": "completed", "color": "#3b82f6"}, format="json")
    assert patch_res.status_code == 200
    assert patch_res.data["status"] == "completed"
    assert patch_res.data["color"] == "#3b82f6"

    # Delete milestone detaches issues and soft-deletes
    del_res = client.delete(f"{base_url}{ms_id}/")
    assert del_res.status_code == 204
    i1.refresh_from_db()
    assert i1.milestone_id is None
    assert ProjectMilestone.objects.filter(project=project, deleted_at__isnull=True).count() == 0
