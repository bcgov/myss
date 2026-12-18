import { Button, ToggleButton } from "@bcgov/design-system-react-components";
import { ApplicationRequestError } from "@myss/web-common/api";
import { StatusPill } from "@myss/web-common/components";
import { useEffect, useState } from "react";
import { Link } from "react-router";

import toggles from "./toggles.module.css";
import styles from "./AssessmentWorkspace.module.css";
import AttachedFilesPane from "./AttachedFilesPane";
import { readOnlyReason } from "./labels";
import Navigator, { type WorkspaceView } from "./Navigator";
import NotesPane from "./NotesPane";
import Overview from "./Overview";
import PreviewPane from "./PreviewPane";
import SectionContent from "./SectionContent";
import SplitPane, { SPLIT_DEFAULT } from "./SplitPane";
import SubmissionChooser from "./SubmissionChooser";
import { useMarking } from "./useMarking";
import {
  downloadReviewAttachment,
  type ReviewAttachmentPayload,
} from "@/api/review";
import { DocumentCache } from "@/lib/documentCache";
import {
  useWorkspace,
  useWorkspaceNote,
  useWorkspacePickUp,
  type WorkspacePayload,
} from "@/hooks/useAssessment";
import { paths, applicationPath } from "@/routes/paths";

// The assessment workspace for one case: the navigator on the left; on the
// right a top pane (Notes or Attached files, or neither) and below it the
// Overview or a section, beside the selected document's preview. Changing
// section changes only the section; the top pane, the selected document and
// the divider stay as they were. Everything here belongs to one case: the
// page mounts a new workspace for another case, which starts afresh.

type TopPane = "notes" | "files" | null;

function loadFailure(error: Error): string {
  if (error instanceof ApplicationRequestError && error.status === 404) {
    return "This application cannot be found. It may not exist, or it has not been submitted.";
  }
  if (error instanceof ApplicationRequestError && error.status === 502) {
    return "The application's form could not be read, so the application cannot be shown. Try again later.";
  }
  return "The application could not be loaded. Reload to try again.";
}

function noteFailure(error: Error): string {
  if (error instanceof ApplicationRequestError && error.isConflict) {
    return "The note was not saved because the case changed. It has been reloaded; check it and add the note again.";
  }
  if (error instanceof TypeError) {
    return "The note was not saved: the connection was lost. Try again.";
  }
  return "The note could not be saved. Try again.";
}

export default function AssessmentWorkspace({
  applicationId,
}: Readonly<{ applicationId: string }>) {
  const [submission, setSubmission] = useState<number | null>(null);
  // An earlier submission that could not be loaded; the latest is shown.
  const [failedSubmission, setFailedSubmission] = useState<number | null>(null);
  const query = useWorkspace(applicationId, submission);
  // The case's documents, each downloaded once while it is open. The page
  // mounts a new workspace for another case, so this starts empty there.
  const [documents] = useState(
    () =>
      new DocumentCache((documentId, signal) =>
        downloadReviewAttachment(applicationId, documentId, signal),
      ),
  );
  useEffect(() => () => documents.clear(), [documents]);

  // An earlier submission failed to load: go back to the latest, which is
  // already loaded, and say which one failed. Set during render, the way
  // React derives state, so the error page never shows for it.
  if (query.error && submission !== null) {
    setFailedSubmission(submission);
    setSubmission(null);
  }

  function chooseSubmission(number: number | null) {
    setFailedSubmission(null);
    setSubmission(number);
  }

  if (query.isPending) return <output>Loading application…</output>;
  if (query.error && !query.data) {
    return (
      <>
        <p role="alert">{loadFailure(query.error)}</p>
        <Link to={paths.applications}>← Back to the queue</Link>
      </>
    );
  }
  return (
    <Workspace
      applicationId={applicationId}
      workspace={query.data}
      isSwitching={query.isPlaceholderData}
      onChooseSubmission={chooseSubmission}
      failedSubmission={failedSubmission}
      documents={documents}
    />
  );
}

function Workspace({
  applicationId,
  workspace: loaded,
  isSwitching,
  onChooseSubmission,
  failedSubmission,
  documents,
}: Readonly<{
  applicationId: string;
  workspace: WorkspacePayload;
  /** True while another submission loads and this one is still shown. */
  isSwitching: boolean;
  onChooseSubmission: (submission: number | null) => void;
  failedSubmission: number | null;
  documents: DocumentCache;
}>) {
  const workspace = isSwitching ? { ...loaded, canMark: false } : loaded;
  const [view, setView] = useState<WorkspaceView>({ kind: "overview" });
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [topPane, setTopPane] = useState<TopPane>(null);
  const [selected, setSelected] = useState<ReviewAttachmentPayload | null>(
    null,
  );
  const [split, setSplit] = useState(SPLIT_DEFAULT);
  const [noteText, setNoteText] = useState("");
  const marking = useMarking(applicationId, workspace);
  const pickUp = useWorkspacePickUp(applicationId);
  const note = useWorkspaceNote(applicationId);

  const sectionIndex =
    view.kind === "section"
      ? workspace.sections.findIndex((s) => s.id === view.id)
      : -1;
  const section = sectionIndex >= 0 ? workspace.sections[sectionIndex] : null;
  const reason = readOnlyReason(workspace);

  function toggleTopPane(pane: Exclude<TopPane, null>) {
    setTopPane((open) => (open === pane ? null : pane));
  }

  function addNote() {
    const sent = noteText;
    const text = sent.trim();
    if (!text) return;
    // Only what was sent is cleared; anything typed while it saved stays.
    note.mutate(text, {
      onSuccess: () =>
        setNoteText((current) =>
          current.startsWith(sent)
            ? current.slice(sent.length).trimStart()
            : current,
        ),
    });
  }

  // Focus goes back to where the document was chosen: its button in
  // Attached files when that is open, otherwise the Attached files toggle.
  function closePreview() {
    const closing = selected;
    setSelected(null);
    const button =
      topPane === "files" && closing
        ? document.querySelector<HTMLElement>(
            `[data-document-id="${CSS.escape(closing.id)}"]`,
          )
        : null;
    (button ?? document.getElementById("assessment-files-toggle"))?.focus();
  }

  return (
    <div className={styles.host}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>
            Assessment{" "}
            <span className={styles.reference}>
              {workspace.referenceNumber}
            </span>
          </h1>
          <StatusPill status={workspace.status} assignee={workspace.assignee} />
          <div className={styles.actions}>
            {workspace.canPickUp && (
              <Button
                size="small"
                isPending={pickUp.isPending}
                onPress={() => pickUp.mutate()}
              >
                Pick up for review
              </Button>
            )}
            <Link to={applicationPath(applicationId)}>
              Decisions on the review page
            </Link>
          </div>
        </div>
        {pickUp.error && (
          <p role="alert" className={styles.error}>
            The case could not be picked up:{" "}
            {pickUp.error instanceof ApplicationRequestError &&
            pickUp.error.isConflict
              ? "another worker changed it first. It has been reloaded."
              : "try again."}
          </p>
        )}
        <SubmissionChooser
          workspace={workspace}
          onChoose={onChooseSubmission}
        />
        {failedSubmission !== null && (
          <p role="alert" className={styles.error}>
            Submission {failedSubmission} could not be loaded. The latest
            submission is shown instead.
          </p>
        )}
        {reason && workspace.isLatest && (
          <p className={styles.readOnly} role="status">
            {reason}
          </p>
        )}
        <div
          role="group"
          aria-label="Top pane"
          className={`${styles.paneButtons} ${toggles.toggles}`}
        >
          <ToggleButton
            size="small"
            isSelected={topPane === "notes"}
            onChange={() => toggleTopPane("notes")}
            aria-controls={
              topPane === "notes" ? "assessment-top-pane" : undefined
            }
          >
            Notes ({workspace.notes.length})
          </ToggleButton>
          <ToggleButton
            id="assessment-files-toggle"
            size="small"
            isSelected={topPane === "files"}
            onChange={() => toggleTopPane("files")}
            aria-controls={
              topPane === "files" ? "assessment-top-pane" : undefined
            }
          >
            Attached files
          </ToggleButton>
        </div>
      </header>
      <div className={styles.body}>
        <div className={styles.navigator}>
          <Navigator
            sections={workspace.sections}
            view={section ? view : { kind: "overview" }}
            onSelect={setView}
            isCollapsed={navCollapsed}
            onCollapsedChange={setNavCollapsed}
          />
        </div>
        <div className={styles.panes}>
          {topPane && (
            <div id="assessment-top-pane" className={styles.topPane}>
              {topPane === "notes" ? (
                <NotesPane
                  notes={workspace.notes}
                  canAdd={workspace.canAddNote}
                  text={noteText}
                  onTextChange={setNoteText}
                  onAdd={addNote}
                  isSaving={note.isPending}
                  error={note.error ? noteFailure(note.error) : null}
                />
              ) : (
                <AttachedFilesPane
                  applicationId={applicationId}
                  selectedId={selected?.id ?? null}
                  onSelect={setSelected}
                  loadDocument={(documentId, signal) =>
                    documents.load(documentId, signal)
                  }
                />
              )}
            </div>
          )}
          <SplitPane
            firstId="assessment-content"
            value={split}
            onChange={setSplit}
            first={
              section ? (
                <SectionContent
                  section={section}
                  number={sectionIndex + 1}
                  canMark={workspace.canMark}
                  earlierSubmission={!workspace.isLatest}
                  marking={marking}
                />
              ) : (
                <Overview workspace={workspace} />
              )
            }
            second={
              selected ? (
                <PreviewPane
                  document={selected}
                  loadDocument={(signal) => documents.load(selected.id, signal)}
                  onClose={closePreview}
                />
              ) : null
            }
          />
        </div>
      </div>
    </div>
  );
}
