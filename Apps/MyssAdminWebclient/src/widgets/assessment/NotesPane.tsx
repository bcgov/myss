import { Button, TextArea } from "@bcgov/design-system-react-components";

import styles from "./NotesPane.module.css";
import { formatWhen } from "./labels";
import type { WorkspaceNote } from "@/hooks/useAssessment";

/** Mirrors NotePayload.MaxLength in the API. */
const MAX_LENGTH = 4000;

/**
 * The case's notes, newest first, and for the assigned worker a box to add
 * one. The text being written belongs to the workspace, so it is kept when
 * the worker changes section or pane.
 */
export default function NotesPane({
  notes,
  canAdd,
  text,
  onTextChange,
  onAdd,
  isSaving,
  error,
}: Readonly<{
  notes: WorkspaceNote[];
  canAdd: boolean;
  text: string;
  onTextChange: (text: string) => void;
  onAdd: () => void;
  isSaving: boolean;
  error: string | null;
}>) {
  return (
    <section aria-labelledby="assessment-notes-heading" className={styles.host}>
      <h2 id="assessment-notes-heading" className={styles.heading}>
        Notes
      </h2>
      {canAdd ? (
        <div className={styles.add}>
          <TextArea
            label="Add a note"
            description="Only workers can see notes."
            value={text}
            onChange={onTextChange}
            maxLength={MAX_LENGTH}
          />
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div>
            <Button
              variant="secondary"
              size="small"
              isDisabled={isSaving || text.trim() === ""}
              onPress={onAdd}
            >
              Add note
            </Button>
          </div>
        </div>
      ) : (
        <p className={styles.readOnly}>
          You can read notes on this case. Only the worker who has it under
          review can add one.
        </p>
      )}
      {notes.length === 0 ? (
        <p>No notes yet.</p>
      ) : (
        <ol className={styles.list} aria-label="Notes, newest first">
          {notes.map((note, index) => (
            <li key={`${note.createdAt}-${index}`} className={styles.note}>
              <p className={styles.meta}>
                {note.author}, {formatWhen(note.createdAt)}
              </p>
              <p className={styles.text}>{note.text}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
