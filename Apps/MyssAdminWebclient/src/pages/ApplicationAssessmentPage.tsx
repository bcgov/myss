import { useParams } from "react-router";

import styles from "./ApplicationAssessmentPage.module.css";
import AssessmentWorkspace from "@/widgets/assessment/AssessmentWorkspace";

/**
 * One case in the assessment workspace, opened from the queue. Keyed by the
 * case, so opening another starts afresh: Overview, no document selected,
 * the panes at their first sizes.
 */
export default function ApplicationAssessmentPage() {
  const { id } = useParams<{ id: string }>();

  return (
    <div className={styles.page}>
      <AssessmentWorkspace key={id} applicationId={id!} />
    </div>
  );
}
