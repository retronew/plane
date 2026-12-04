import { render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { beforeEach, expect, it, vi } from "vitest";
import { WEB_SWR_CONFIG } from "@plane/constants";
import { WorkflowApprovalCard } from "./approval-card";

const state = vi.hoisted(() => ({
  issue: { id: "issue-1", name: "BUGS-26", type_id: "type-1", state_id: "open" },
  approvals: vi.fn(),
  fetchIssue: vi.fn(),
  historyRevision: 0,
}));

vi.mock("@plane/i18n", () => ({
  useTranslation: () => ({
    t: (key: string, params?: { name?: string }) => (params?.name ? `${key}: ${params.name}` : key),
  }),
  getCurrentLanguage: () => "en",
}));
vi.mock("@plane/blocks/toast", () => ({ setToast: vi.fn() }));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
vi.mock("@/hooks/store/user", () => ({ useUser: () => ({ data: { id: "requester" } }) }));
vi.mock("@/hooks/store/use-issue-detail", () => ({
  useIssueDetail: () => ({
    issue: {
      getIssueById: () => state.issue,
      fetchIssue: state.fetchIssue,
    },
  }),
}));
vi.mock("@/hooks/store/use-project-workflow", () => ({
  useProjectWorkflow: () => ({
    historyRevision: { "proj-1": state.historyRevision },
    resolve: () => ({
      enabled: true,
      is_active: true,
      version: 2,
      states: [
        { id: "open", name: "OPEN", group: "unstarted", color: "#999" },
        { id: "fixed", name: "Fixed", group: "started", color: "#09f" },
        { id: "rejected", name: "Rejected", group: "started", color: "#f33" },
        { id: "closed", name: "Closed", group: "completed", color: "#0a0" },
      ],
      transitions: [
        { kind: "approval", source_id: "fixed" },
        { kind: "approval", source_id: "rejected" },
      ],
    }),
    service: {
      approvals: state.approvals,
      decide: vi.fn(),
      reapply: vi.fn(),
      withdraw: vi.fn(),
    },
  }),
}));

const withdrawnEntry = {
  id: "approval-1",
  source_id: "fixed",
  status: "cancelled",
  created_at: "2026-12-04T02:36:09Z",
  branches: [],
  decision: null,
  withdrawal: {
    actor_id: "requester",
    actor_name: "陈焓",
    at: "2026-12-04T02:36:28Z",
    previous_state_id: "open",
  },
};

const rejectedEntry = {
  id: "approval-2",
  source_id: "rejected",
  status: "rejected",
  created_at: "2026-12-04T02:38:05Z",
  branches: [
    {
      id: "branch-2",
      destination_id: "closed",
      reject_state_id: "open",
      approvers: [{ id: "approver-1", name: "陈和平" }],
    },
  ],
  decision: {
    actor_id: "approver-1",
    transition_id: "branch-2",
    outcome: "reject",
    at: "2026-12-04T02:39:29Z",
    note: "大家讨论是bug，请正常修复",
  },
  withdrawal: null,
};

beforeEach(() => {
  state.issue = { id: "issue-1", name: "BUGS-26", type_id: "type-1", state_id: "open" };
  state.historyRevision = 0;
  state.approvals.mockReset();
  state.fetchIssue.mockReset();
});

it("refetches approval history when an issue returns to a previously visited state under WEB_SWR_CONFIG", async () => {
  const cache = new Map();
  state.approvals
    .mockResolvedValueOnce({ pending: null, results: [withdrawnEntry] })
    .mockResolvedValueOnce({
      pending: {
        id: "approval-2",
        version: 1,
        status: "pending",
        source_id: "rejected",
        can_decide: false,
        can_withdraw: true,
        previous_state_id: "open",
        created_at: "2026-12-04T02:38:05Z",
        branches: rejectedEntry.branches,
        decision: null,
        withdrawal: null,
      },
      results: [
        {
          id: "approval-2",
          status: "pending",
          source_id: "rejected",
          created_at: "2026-12-04T02:38:05Z",
          branches: rejectedEntry.branches,
          decision: null,
          withdrawal: null,
        },
        withdrawnEntry,
      ],
    })
    .mockResolvedValueOnce({ pending: null, results: [rejectedEntry, withdrawnEntry] });

  const renderCard = () => (
    <SWRConfig value={{ ...WEB_SWR_CONFIG, provider: () => cache }}>
      <WorkflowApprovalCard workspaceSlug="software" projectId="proj-1" issueId="issue-1" disabled={false} />
    </SWRConfig>
  );

  // 1. Issue starts in OPEN with 1 historical withdrawn approval
  const view = render(renderCard());
  await waitFor(() => expect(screen.getByText("web.workflow_ui.withdrawn")).toBeTruthy());
  expect(screen.queryByText("web.workflow_ui.approval_status.rejected")).toBeNull();

  // 2. Issue moves to Rejected (pending approval #2)
  state.issue = { ...state.issue, state_id: "rejected" };
  view.rerender(renderCard());
  await waitFor(() => expect(screen.getByText("web.workflow_ui.pending_approval")).toBeTruthy());

  // 3. Another user rejects approval #2 -> issue returns to OPEN
  state.issue = { ...state.issue, state_id: "open" };
  view.rerender(renderCard());

  // Must NOT serve the stale 1-item cache from step 1; must display both rejected and withdrawn entries
  await waitFor(() => expect(screen.getByText("web.workflow_ui.approval_status.rejected")).toBeTruthy());
  expect(screen.getByText("web.workflow_ui.decision_by: 陈和平")).toBeTruthy();
  expect(screen.getByText("大家讨论是bug，请正常修复")).toBeTruthy();
  expect(screen.getByText("web.workflow_ui.withdrawn")).toBeTruthy();
});

it("refetches fresh approval history when remounting the card for an issue under WEB_SWR_CONFIG", async () => {
  const cache = new Map();
  state.approvals
    .mockResolvedValueOnce({ pending: null, results: [withdrawnEntry] })
    .mockResolvedValueOnce({ pending: null, results: [rejectedEntry, withdrawnEntry] });

  const renderCard = () => (
    <SWRConfig value={{ ...WEB_SWR_CONFIG, provider: () => cache }}>
      <WorkflowApprovalCard workspaceSlug="software" projectId="proj-1" issueId="issue-1" disabled={false} />
    </SWRConfig>
  );

  const first = render(renderCard());
  await waitFor(() => expect(screen.getByText("web.workflow_ui.withdrawn")).toBeTruthy());
  first.unmount();

  // Remounting (e.g., reopening peek overview) must revalidate stale cache
  render(renderCard());
  await waitFor(() => expect(screen.getByText("web.workflow_ui.approval_status.rejected")).toBeTruthy());
  expect(screen.getByText("web.workflow_ui.withdrawn")).toBeTruthy();
});
