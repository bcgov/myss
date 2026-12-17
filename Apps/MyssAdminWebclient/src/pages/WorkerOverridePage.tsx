import { useParams } from "react-router";

import { useRoles } from "@/auth/useRoles";
import IdDocumentsPanel from "@/widgets/workerOverride/IdDocumentsPanel";
import WorkerOverrideForm from "@/widgets/workerOverride/WorkerOverrideForm";
import pageStyles from "./Page.module.css";

/**
 * One worker override application, opened from its link: the draft to fill in
 * and submit, or what was submitted, and below it the applicant's ID documents
 * for AO workers, reviewers and administrators.
 */
export default function WorkerOverridePage() {
    const { id } = useParams<{ id: string }>();
    const { canReadIdDocuments } = useRoles();

    return (
        <div className={pageStyles.page}>
            <h1>Worker override: Application for Assistance</h1>
            <WorkerOverrideForm applicationId={id!} />
            {canReadIdDocuments && <IdDocumentsPanel applicationId={id!} />}
        </div>
    );
}
