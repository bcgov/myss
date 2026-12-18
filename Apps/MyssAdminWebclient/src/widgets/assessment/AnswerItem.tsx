import styles from "./AnswerItem.module.css";
import MarkButtons from "./MarkButtons";
import { formatWhen, itemTitle, MARK_LABELS } from "./labels";
import type { MarkFeedback } from "./useMarking";
import type { AnswerMark, WorkspaceItem } from "@/hooks/useAssessment";

// One question in a section: the question in bold, the submitted answer (or
// the files sent for a document question) beneath it as plain text, the
// mark buttons, and what the mark is, who set it and whether it saved.

function Answer({ item }: Readonly<{ item: WorkspaceItem }>) {
  if (item.kind === "ANSWER") {
    return (
      <p className={styles.value}>
        {item.value ?? <span className={styles.missing}>No answer</span>}
      </p>
    );
  }
  if (item.files.length === 0) {
    return (
      <p className={styles.value}>
        <span className={styles.missing}>Not submitted</span>
      </p>
    );
  }
  return (
    <ul className={styles.files} aria-label={`Files for ${item.label}`}>
      {item.files.map((file) => (
        <li key={file.id}>
          {file.fileName ?? "Unnamed file"}
          {!file.available && (
            <span className={styles.missing}> (no longer available)</span>
          )}
        </li>
      ))}
    </ul>
  );
}

function MarkState({
  item,
  shown,
  feedback,
}: Readonly<{
  item: WorkspaceItem;
  shown: AnswerMark | null;
  feedback: MarkFeedback | undefined;
}>) {
  const saved =
    item.mark && item.markedBy && item.markedAt
      ? `${MARK_LABELS[item.mark]} by ${item.markedBy}, ${formatWhen(item.markedAt)}`
      : item.mark
        ? MARK_LABELS[item.mark]
        : "Not reviewed";
  return (
    <>
      <p className={styles.state}>
        {feedback?.state === "saving"
          ? `${shown ? MARK_LABELS[shown] : "Not reviewed"}, saving…`
          : saved}
      </p>
      <div aria-live="polite" className={styles.state}>
        {feedback?.state === "saved" && <span>Saved</span>}
      </div>
      {feedback?.state === "failed" && (
        <p role="alert" className={styles.failed}>
          {feedback.message}
        </p>
      )}
    </>
  );
}

export default function AnswerItem({
  item,
  shown,
  feedback,
  canMark,
  onChoose,
}: Readonly<{
  item: WorkspaceItem;
  /** The mark shown: a choice being saved, or the saved one. */
  shown: AnswerMark | null;
  feedback: MarkFeedback | undefined;
  canMark: boolean;
  onChoose: (mark: AnswerMark) => void;
}>) {
  const title = itemTitle(item.label, item.rowLabel);
  return (
    <li className={styles.item}>
      <div className={styles.content}>
        <h3 className={styles.question}>{title}</h3>
        <Answer item={item} />
      </div>
      <div className={styles.marking}>
        <MarkButtons
          question={title}
          mark={shown}
          isDisabled={!canMark}
          onChoose={onChoose}
        />
        <MarkState item={item} shown={shown} feedback={feedback} />
      </div>
    </li>
  );
}
