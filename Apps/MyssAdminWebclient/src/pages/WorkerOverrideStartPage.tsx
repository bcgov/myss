import { useCallback } from "react";
import { Link, useNavigate } from "react-router";
import {
    ApplicationRequestError,
    SubmissionRejectedError,
} from "@myss/web-common/api";

import {
    useStartWorkerOverride,
    WORKER_OVERRIDE_KEYWORDS,
    type WorkerOverrideClientDetails,
} from "@/hooks/useWorkerOverride";
import { paths, workerOverridePath } from "@/routes/paths";
import ClientDetailsForm from "@/widgets/workerOverride/ClientDetailsForm";
import pageStyles from "./Page.module.css";

/**
 * Worker override (MYSS-321): where a worker starts an Application for
 * Assistance for a client who cannot submit their own. The worker enters the
 * client's details first (MYSS-392), as a citizen gives theirs at
 * registration; starting makes a draft with them and opens it. The
 * unsubmitted list (MYSS-322) is how it is found again.
 */
export default function WorkerOverrideStartPage() {
    const navigate = useNavigate();
    const start = useStartWorkerOverride();
    const { mutate } = start;

    const handleStart = useCallback(
        (client: WorkerOverrideClientDetails) => {
            mutate(client, {
                onSuccess: (draft) => {
                    void navigate(workerOverridePath(draft.id));
                },
            });
        },
        [mutate, navigate],
    );

    // Field errors go on the fields; anything else is said here.
    const fieldError =
        start.error instanceof SubmissionRejectedError ? start.error : null;
    const pageError = start.error && !fieldError ? start.error : null;
    const notPublished =
        pageError instanceof ApplicationRequestError &&
        pageError.keyword === WORKER_OVERRIDE_KEYWORDS.specNotPublished;

    return (
        <div className={pageStyles.page}>
            <h1>Worker override</h1>
            <p>
                Submit an Application for Assistance for a client who cannot
                submit their own. Enter the client&apos;s details below, then
                fill in the latest published Application for Assistance, the
                same form the client would fill in. Submitting creates a worker
                override account for the client from these details and puts
                the application in the review queue. Nothing is sent to the
                client.
            </p>
            <p>
                To carry on with one already started, see the{" "}
                <Link to={paths.workerOverrideDrafts}>
                    unsubmitted IA applications
                </Link>
                .
            </p>
            <h2>Client details</h2>
            {pageError && (
                <p role="alert">
                    {notPublished
                        ? "The worker override form has not been published yet."
                        : `The application could not be started: ${pageError.message}`}
                </p>
            )}
            <ClientDetailsForm
                label="Client details"
                submitLabel="Start an application"
                isPending={start.isPending}
                error={fieldError}
                onSubmit={handleStart}
            />
        </div>
    );
}
