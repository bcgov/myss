import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ApplicationRequestError } from "@myss/web-common/api";

import {
  getWorkspace,
  setMark,
  type MarkInput,
  type WorkspacePayload,
} from "@/api/assessment";
import { addReviewNote, performReviewAction } from "@/api/review";
import { REVIEW_QUERY_KEY, reviewApplicationKey } from "@/hooks/useReview";

// React-query hooks for the assessment workspace. Every write on one case
// (mark, note, pick-up) shares one mutation scope, so they run one at a time
// in the order the worker made them. Pick-up and note send a stream version;
// each mark raises it, so they read the newest one when they run, not when
// they were queued.

export type {
  AnswerMark,
  SectionStatus,
  WorkspaceActor,
  WorkspaceItem,
  WorkspaceNote,
  WorkspacePayload,
  WorkspaceSection,
  WorkspaceUpdate,
} from "@/api/assessment";
export { MARK_KEYWORDS } from "@/api/assessment";

/** Every workspace read of one application, whichever submission. */
export function workspacePrefix(id: string) {
  return [...reviewApplicationKey(id), "workspace"] as const;
}

/** One submission's workspace; null is the latest. */
export function workspaceKey(id: string, submission: number | null) {
  return [...workspacePrefix(id), submission ?? "latest"] as const;
}

function scopeOf(id: string) {
  return { id: `assessment:${id}` };
}

// A 4xx is an answer (404 not found, 403 not a worker), not a fault.
function shouldRetry(failureCount: number, error: Error): boolean {
  if (
    error instanceof ApplicationRequestError &&
    error.status >= 400 &&
    error.status < 500
  ) {
    return false;
  }
  return failureCount < 2;
}

/**
 * One submission's workspace. While another submission loads, the one shown
 * stays on screen (isPlaceholderData), read-only.
 */
export function useWorkspace(id: string, submission: number | null) {
  return useQuery({
    queryKey: workspaceKey(id, submission),
    queryFn: () => getWorkspace(id, submission),
    retry: shouldRetry,
    placeholderData: keepPreviousData,
  });
}

/** The highest stream version any cached read of this application holds. */
function newestStreamVersion(queryClient: QueryClient, id: string): number {
  const versions = queryClient
    .getQueriesData<WorkspacePayload>({ queryKey: workspacePrefix(id) })
    .map(([, data]) => data?.streamVersion ?? 0);
  return Math.max(0, ...versions);
}

function refreshAfterWrite(queryClient: QueryClient, id: string) {
  // The queue shows the status and assignee too.
  void queryClient.invalidateQueries({
    queryKey: REVIEW_QUERY_KEY,
    exact: true,
  });
  // Awaited, so the next queued write reads the new stream version.
  return queryClient.invalidateQueries({ queryKey: workspacePrefix(id) });
}

/**
 * Sets or clears one answer's mark. The response is the latest workspace,
 * which replaces the cached one at once, so the section statuses follow. On a
 * 409 the workspace is reloaded so the worker sees why.
 */
export function useSetMark(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationFn: (input: MarkInput) => setMark(id, input),
    onSuccess: async (workspace) => {
      // A read already in flight was answered before this mark; landing
      // after it, it would show the old mark again. Cancelled, it keeps the
      // data it had, which this response then replaces.
      await Promise.all([
        queryClient.cancelQueries({ queryKey: workspaceKey(id, null) }),
        queryClient.cancelQueries({
          queryKey: workspaceKey(id, workspace.submission),
        }),
      ]);
      queryClient.setQueryData(workspaceKey(id, null), workspace);
      queryClient.setQueryData(
        workspaceKey(id, workspace.submission),
        workspace,
      );
    },
    onError: (error) => {
      if (error instanceof ApplicationRequestError && error.isConflict) {
        return queryClient.invalidateQueries({
          queryKey: workspacePrefix(id),
        });
      }
    },
  });
}

/** Picks the case up: Under Review, assigned to the caller. */
export function useWorkspacePickUp(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationFn: () =>
      performReviewAction(id, "review", newestStreamVersion(queryClient, id)),
    onSettled: () => refreshAfterWrite(queryClient, id),
  });
}

/** Adds an internal note to a case the caller has Under Review. */
export function useWorkspaceNote(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: scopeOf(id),
    mutationFn: (text: string) =>
      addReviewNote(id, text, newestStreamVersion(queryClient, id)),
    onSettled: () => refreshAfterWrite(queryClient, id),
  });
}
