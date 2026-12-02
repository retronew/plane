import pytest
from django.utils import timezone

from plane.db.models import Issue, IssueComment, Project, State, User, Workspace
from plane.utils.filters.filterset import IssueFilterSet


@pytest.mark.unit
@pytest.mark.django_db
def test_has_comments_and_commented_by_filters():
    alice = User.objects.create(email="alice@example.com", username="alice", is_active=True)
    bob = User.objects.create(email="bob@example.com", username="bob", is_active=True)
    ws = Workspace.objects.create(name="WS", slug="ws-comments-filter", owner=alice)
    project = Project.objects.create(workspace=ws, name="Proj", identifier="CMT", created_by=alice)
    state = State.objects.create(workspace=ws, project=project, name="Todo", group="unstarted", color="#aaa")

    issue_alice = Issue.objects.create(workspace=ws, project=project, name="Alice commented", state=state)
    issue_bob = Issue.objects.create(workspace=ws, project=project, name="Bob commented", state=state)
    issue_none = Issue.objects.create(workspace=ws, project=project, name="No comments", state=state)
    issue_deleted_comment = Issue.objects.create(workspace=ws, project=project, name="Deleted comment", state=state)

    IssueComment.objects.create(workspace=ws, project=project, issue=issue_alice, actor=alice, comment_html="<p>hi</p>")
    IssueComment.objects.create(workspace=ws, project=project, issue=issue_bob, actor=bob, comment_html="<p>yo</p>")
    IssueComment.objects.create(
        workspace=ws,
        project=project,
        issue=issue_deleted_comment,
        actor=alice,
        comment_html="<p>gone</p>",
        deleted_at=timezone.now(),
    )

    qs = Issue.objects.filter(project=project)

    # has_comments=true excludes uncommented and soft-deleted-only comments
    with_comments = set(IssueFilterSet({"has_comments": "true"}, queryset=qs).qs.values_list("id", flat=True))
    assert with_comments == {issue_alice.id, issue_bob.id}

    # has_comments=false includes uncommented and soft-deleted-only comments
    without_comments = set(IssueFilterSet({"has_comments": "false"}, queryset=qs).qs.values_list("id", flat=True))
    assert without_comments == {issue_none.id, issue_deleted_comment.id}

    # commented_by_id single actor
    by_alice = set(IssueFilterSet({"commented_by_id": str(alice.id)}, queryset=qs).qs.values_list("id", flat=True))
    assert by_alice == {issue_alice.id}

    # commented_by_id__in multiple actors
    by_both = set(
        IssueFilterSet({"commented_by_id__in": f"{alice.id},{bob.id}"}, queryset=qs).qs.values_list("id", flat=True)
    )
    assert by_both == {issue_alice.id, issue_bob.id}
