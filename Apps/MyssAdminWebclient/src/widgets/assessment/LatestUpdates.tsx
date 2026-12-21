import styles from "./LatestUpdates.module.css";
import { actorName, formatWhen, itemTitle } from "./labels";
import type { WorkspaceUpdate } from "@/hooks/useAssessment";
import { historyLabel } from "@/lib/reviewHistory";

// What has happened to the case, newest first, read-only. The server leaves
// marks out and lists only the difference between two submissions.

function describe(update: WorkspaceUpdate): string {
  switch (update.kind) {
    case "HISTORY":
      return historyLabel(update.code ?? "");
    case "NOTE":
      return "Note added";
    case "DOCUMENTS_ADDED":
      return update.documentCount === 1
        ? "1 document added"
        : `${update.documentCount ?? 0} documents added`;
    case "ANSWERS_CHANGED":
      return update.changes.length === 1
        ? "1 answer changed"
        : `${update.changes.length} answers changed`;
  }
}

function Shown({ value }: Readonly<{ value: string | null }>) {
  return value === null ? <em>No answer</em> : <>“{value}”</>;
}

export default function LatestUpdates({
  updates,
}: Readonly<{ updates: WorkspaceUpdate[] }>) {
  return (
    <section aria-labelledby="assessment-updates-heading">
      <h3 id="assessment-updates-heading">Latest Updates</h3>
      {updates.length === 0 ? (
        <p>Nothing has happened to this case yet.</p>
      ) : (
        <ol className={styles.list}>
          {updates.map((update, index) => (
            <li key={`${update.occurredAt}-${index}`} className={styles.entry}>
              <p className={styles.what}>{describe(update)}</p>
              <p className={styles.meta}>
                By {actorName(update.actor)}, {formatWhen(update.occurredAt)}
              </p>
              {update.kind === "NOTE" && update.text && (
                <p className={styles.text}>{update.text}</p>
              )}
              {update.kind === "ANSWERS_CHANGED" && (
                <ul className={styles.changes}>
                  {update.changes.map((change, i) => (
                    <li key={i}>
                      {itemTitle(change.label, change.rowLabel)}: from{" "}
                      <Shown value={change.from} /> to{" "}
                      <Shown value={change.to} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
