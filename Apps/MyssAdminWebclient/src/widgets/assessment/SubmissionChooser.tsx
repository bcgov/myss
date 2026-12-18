import {
  Button,
  InlineAlert,
  Select,
} from "@bcgov/design-system-react-components";

import styles from "./SubmissionChooser.module.css";
import { actorName, formatWhen } from "./labels";
import type { WorkspacePayload } from "@/hooks/useAssessment";

/**
 * The choice of submission, offered only when there was more than one, by
 * submission date. On an earlier one, a notice says so and returns to the
 * latest in one step.
 */
export default function SubmissionChooser({
  workspace,
  onChoose,
}: Readonly<{
  workspace: WorkspacePayload;
  /** The chosen submission's number; null is the latest. */
  onChoose: (submission: number | null) => void;
}>) {
  const { submissions } = workspace;
  if (submissions.length < 2) return null;
  const latest = submissions[submissions.length - 1].number;
  const shown = submissions.find((s) => s.number === workspace.submission);

  return (
    <div className={styles.host}>
      <div className={styles.picker}>
        <Select
          label="Submission"
          size="small"
          items={[...submissions].reverse().map((s) => ({
            id: String(s.number),
            label: `${formatWhen(s.submittedAt)}${s.number === latest ? " (latest)" : ""}`,
            description: `Submitted by ${actorName(s.submittedBy)}`,
          }))}
          value={String(workspace.submission)}
          onChange={(key) => {
            if (key === null) return;
            const number = Number(key);
            onChoose(number === latest ? null : number);
          }}
        />
      </div>
      {!workspace.isLatest && shown && (
        <InlineAlert
          variant="warning"
          role="status"
          title="You are viewing an earlier submission"
          description={`This is the submission of ${formatWhen(shown.submittedAt)}, with its marks as they stood when it was replaced. Nothing can be changed.`}
          buttons={
            <Button
              variant="secondary"
              size="small"
              onPress={() => onChoose(null)}
            >
              Return to the latest submission
            </Button>
          }
        />
      )}
    </div>
  );
}
