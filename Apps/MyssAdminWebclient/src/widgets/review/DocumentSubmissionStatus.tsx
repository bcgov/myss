import { plainText } from "@myss/formio";

import styles from "./ReviewDocuments.module.css";
import { useDocumentRequirements } from "@/hooks/useReview";

// What documents the application asked for and whether each was submitted. The
// API reads the rows from the form the application was made on, under the
// labels the applicant saw, so a question added to the form shows here by
// itself.

export default function DocumentSubmissionStatus({
  applicationId,
}: Readonly<{ applicationId: string }>) {
  const { data, error, isPending } = useDocumentRequirements(applicationId);

  return (
    <section aria-labelledby="document-status-heading">
      <h2 id="document-status-heading">Document submission status</h2>
      {isPending && <p>Loading document status…</p>}
      {error && (
        <p role="alert">
          The document status could not be loaded. Reload to try again.
        </p>
      )}
      {data && (
        <div className={styles.scroller}>
          <table
            className={styles.table}
            aria-labelledby="document-status-heading"
          >
            <thead>
              <tr>
                <th scope="col">Document requirement</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.questionKey ?? "general-uploader"}>
                  <td>{plainText(row.label, undefined)}</td>
                  <td>{row.submitted ? "Submitted" : "Not submitted"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
