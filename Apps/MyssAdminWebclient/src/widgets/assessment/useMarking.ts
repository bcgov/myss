import { useRef, useState } from "react";

import {
  useSetMark,
  type AnswerMark,
  type WorkspacePayload,
} from "@/hooks/useAssessment";
import { markFailure } from "./labels";

// The worker's marks as they are being saved. A choice shows at once; when
// the server answers, the saved workspace takes over and the answer says
// "Saved", or the choice is dropped (the last saved mark shows again) and the
// answer says why. Writes queue in the hook's mutation scope, so quick marks
// are sent in order.

export type MarkFeedback =
  | { state: "saving" }
  | { state: "saved" }
  | { state: "failed"; message: string };

function withEntry<T>(
  map: ReadonlyMap<string, T>,
  key: string,
  value: T | undefined,
): ReadonlyMap<string, T> {
  const next = new Map(map);
  if (value === undefined) next.delete(key);
  else next.set(key, value);
  return next;
}

export function useMarking(applicationId: string, workspace: WorkspacePayload) {
  const setMark = useSetMark(applicationId);
  // The choice shown for each answer until the server has answered.
  const [pending, setPending] = useState<
    ReadonlyMap<string, AnswerMark | null>
  >(new Map());
  const [feedback, setFeedback] = useState<ReadonlyMap<string, MarkFeedback>>(
    new Map(),
  );
  // The newest choice per answer, so an older answer does not report over it.
  const newest = useRef(new Map<string, number>());
  const sequence = useRef(0);

  // Everything is kept per submission and answer, so what was said about an
  // answer on one submission never shows on another.
  const scoped = (key: string) => `${workspace.submission}:${key}`;

  function shownMark(key: string, saved: AnswerMark | null) {
    const id = scoped(key);
    return pending.has(id) ? (pending.get(id) ?? null) : saved;
  }

  function settle(key: string, mine: number, result: MarkFeedback) {
    if (newest.current.get(key) !== mine) return;
    newest.current.delete(key);
    setPending((map) => withEntry(map, key, undefined));
    setFeedback((map) => withEntry(map, key, result));
  }

  /** Selects a mark; selecting the one shown clears it. */
  function choose(key: string, saved: AnswerMark | null, mark: AnswerMark) {
    const next = shownMark(key, saved) === mark ? null : mark;
    const id = scoped(key);
    const mine = ++sequence.current;
    newest.current.set(id, mine);
    setPending((map) => withEntry(map, id, next));
    setFeedback((map) => withEntry<MarkFeedback>(map, id, { state: "saving" }));
    setMark
      .mutateAsync({ key, mark: next, submission: workspace.submission })
      .then(
        () => settle(id, mine, { state: "saved" }),
        (error: unknown) =>
          settle(id, mine, { state: "failed", message: markFailure(error) }),
      );
  }

  return {
    shownMark,
    feedback: (key: string) => feedback.get(scoped(key)),
    choose,
  };
}
