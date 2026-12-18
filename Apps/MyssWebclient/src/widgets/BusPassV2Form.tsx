import { Button, ProgressCircle } from "@bcgov/design-system-react-components";
import { Form } from "@formio/react";
import type { HostSlotOptions } from "@myss/formio";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import "@formio/js/dist/formio.form.min.css";
import "./FormSpecWidget.css";
import styles from "./BusPassV2Form.module.css";

import { ATTACHMENT_KEYWORDS } from "@/api/attachments";
import {
  BUS_PASS_V2_FORM_SPEC_ID,
  BUS_PASS_V2_KEYWORDS,
  BusPassV2UnavailableError,
  type BusPassV2SubmissionPayload,
} from "@/api/busPassV2";
import {
  BUS_PASS_V2_CONFIRMATION,
  type FormMessageTexts,
} from "@myss/web-common/api";
import {
  SubmissionErrors,
  useClientValidation,
} from "@myss/web-common/components";
import { useSubmitBusPassV2 } from "@/hooks/useBusPassV2";
import {
  errorMessageFor,
  useErrorMessages,
  type ErrorMessageCatalogue,
} from "@/hooks/useErrorMessages";
import { useFeatures } from "@/hooks/useFeatures";
import { useFocusOnMount } from "@/hooks/useFocusOnMount";
import { useFormMessage } from "@/hooks/useFormMessage";
import { useFormSpec } from "@/hooks/usePocForm";
import BusPassV2Documents from "@/widgets/BusPassV2Documents";
import { DOCUMENTS_SLOT, prepareSpec } from "@/widgets/busPassV2Spec";
import SubmissionConfirmation from "@/widgets/SubmissionConfirmation";

// The Bus Pass V2 form (ADR-0012), copied from BusPassForm so V2's screen can
// change without touching V1's. The catalogue's wording wins over these
// fallbacks; the keyword is the contract.
const KEYWORD_MESSAGES: Record<string, string> = {
  [BUS_PASS_V2_KEYWORDS.rejected]:
    "The BC Bus Pass Program could not accept this request. Check that the details you entered match what the ministry has on file, or contact the program for help.",
  [BUS_PASS_V2_KEYWORDS.rateLimited]:
    "Too many requests have been sent from your connection in a short time. Wait a few minutes and try again.",
};

const FALLBACK_REJECTED =
  "The BC Bus Pass Program could not accept this request.";
const MESSAGE_MAY_HAVE_REACHED =
  "Your request was saved, and the ministry may already have it. Do not submit it again. If you do not hear back, contact the ministry and quote the submission ID below.";
const MESSAGE_RETRY_SAFE =
  "Your request was saved but could not be sent to the ministry right now. Try again in a few minutes, or contact the ministry and quote the submission ID below.";
const MESSAGE_NOT_SCANNED =
  "Your documents could not be checked for viruses right now, so your request was not submitted. Try again in a few minutes.";

/** The parts of the Form.io instance this component talks to. */
interface FormInstance {
  emit: (event: string, ...args: unknown[]) => void;
}

function SubmissionOutcome({
  result,
  catalogue,
  confirmation,
  onStartAgain,
}: Readonly<{
  result: BusPassV2SubmissionPayload;
  catalogue: ErrorMessageCatalogue | undefined;
  confirmation: Readonly<FormMessageTexts>;
  onStartAgain: () => void;
}>) {
  if (result.outcome === "Accepted") {
    return (
      <SubmissionConfirmation
        message={confirmation}
        referenceNumber={result.referenceNumber}
        submissionId={result.submissionId}
      />
    );
  }

  return (
    <SubmissionRejected
      result={result}
      catalogue={catalogue}
      onStartAgain={onStartAgain}
    />
  );
}

function SubmissionRejected({
  result,
  catalogue,
  onStartAgain,
}: Readonly<{
  result: BusPassV2SubmissionPayload;
  catalogue: ErrorMessageCatalogue | undefined;
  onStartAgain: () => void;
}>) {
  const headingRef = useFocusOnMount();
  const message = errorMessageFor(
    catalogue,
    result.keyword,
    (result.keyword && KEYWORD_MESSAGES[result.keyword]) ?? FALLBACK_REJECTED,
  );

  return (
    <section
      className={`${styles.outcome} ${styles.rejected}`}
      aria-live="polite"
    >
      <h2 ref={headingRef} tabIndex={-1} className={styles.heading}>
        Request not accepted
      </h2>
      <p>{message}</p>
      <dl className={styles.details}>
        {result.referenceNumber && (
          <>
            <dt>Reference number</dt>
            <dd>{result.referenceNumber}</dd>
          </>
        )}
        {result.errorCode && (
          <>
            <dt>Ministry error code</dt>
            <dd>
              <code>{result.errorCode}</code>
            </dd>
          </>
        )}
        <dt>Submission ID</dt>
        <dd>
          <code>{result.submissionId}</code>
        </dd>
      </dl>
      <div className={styles.actions}>
        <Button variant="secondary" onPress={onStartAgain}>
          Start a new request
        </Button>
      </div>
    </section>
  );
}

function unavailableCopy(
  error: BusPassV2UnavailableError,
  catalogue: ErrorMessageCatalogue | undefined,
): {
  heading: string;
  message: string;
} {
  if (error.keyword === BUS_PASS_V2_KEYWORDS.rateLimited) {
    return {
      heading: "Too many requests",
      message: errorMessageFor(
        catalogue,
        BUS_PASS_V2_KEYWORDS.rateLimited,
        KEYWORD_MESSAGES[BUS_PASS_V2_KEYWORDS.rateLimited],
      ),
    };
  }
  if (error.keyword === ATTACHMENT_KEYWORDS.scanUnavailable) {
    return { heading: "Request not submitted", message: MESSAGE_NOT_SCANNED };
  }
  if (error.mayHaveReachedIcm) {
    return { heading: "Request saved", message: MESSAGE_MAY_HAVE_REACHED };
  }
  return { heading: "Request saved but not sent", message: MESSAGE_RETRY_SAFE };
}

function SubmissionUnavailable({
  error,
  catalogue,
}: Readonly<{
  error: BusPassV2UnavailableError;
  catalogue: ErrorMessageCatalogue | undefined;
}>) {
  const headingRef = useFocusOnMount();
  const { heading, message } = unavailableCopy(error, catalogue);

  return (
    <section className={`${styles.outcome} ${styles.unavailable}`} role="alert">
      <h2 ref={headingRef} tabIndex={-1} className={styles.heading}>
        {heading}
      </h2>
      <p>{message}</p>
      {error.submissionId && (
        <dl className={styles.details}>
          <dt>Submission ID</dt>
          <dd>
            <code>{error.submissionId}</code>
          </dd>
        </dl>
      )}
    </section>
  );
}

/**
 * Renders the latest Bus Pass V2 spec and posts the answers to the V2 endpoint
 * with the spec version the form was rendered under. A new applicant over 65 is
 * also asked for supporting documents, while the Attachments flag is on.
 */
export default function BusPassV2Form() {
  const {
    data: spec,
    error,
    isPending,
  } = useFormSpec(BUS_PASS_V2_FORM_SPEC_ID);
  const { data: catalogue } = useErrorMessages();
  const confirmation = useFormMessage(
    BUS_PASS_V2_FORM_SPEC_ID,
    "confirmation",
    BUS_PASS_V2_CONFIRMATION,
  );
  const submit = useSubmitBusPassV2();
  const clientValidation = useClientValidation();
  const features = useFeatures();
  // Strict, unlike useFeature: if the flags cannot be read, asking for files
  // the API may refuse would cost the applicant the whole request.
  const takesDocuments = features.data?.Attachments === true;
  const [documents, setDocuments] = useState<readonly File[]>([]);
  // Where in the form the documents section goes; null while it is not asked for.
  const [documentsSlot, setDocumentsSlot] = useState<HTMLElement | null>(null);
  const form = useMemo(
    () => spec && prepareSpec(spec.spec, takesDocuments),
    [spec, takesDocuments],
  );
  const formOptions = useMemo(
    () =>
      ({
        noAlerts: true,
        hostSlots: { [DOCUMENTS_SLOT]: setDocumentsSlot },
      }) satisfies HostSlotOptions & { noAlerts: boolean },
    [],
  );

  // Form.io re-enables its submit button only when told the submit finished.
  const formRef = useRef<FormInstance | null>(null);

  if (isPending || features.isPending) return <p>Loading form…</p>;
  if (error || !form) return <p>Could not load the form: {error?.message}</p>;

  if (submit.data) {
    return (
      <SubmissionOutcome
        result={submit.data}
        catalogue={catalogue}
        confirmation={confirmation}
        onStartAgain={() => {
          setDocuments([]);
          submit.reset();
        }}
      />
    );
  }

  const unavailable =
    submit.error instanceof BusPassV2UnavailableError ? submit.error : null;

  // The ministry may already have it: no form, so it cannot be sent twice.
  if (
    unavailable &&
    unavailable.mayHaveReachedIcm &&
    unavailable.keyword !== BUS_PASS_V2_KEYWORDS.rateLimited
  ) {
    return <SubmissionUnavailable error={unavailable} catalogue={catalogue} />;
  }

  const summaryError = clientValidation.error ?? submit.error;

  return (
    <section className={styles.formHost} aria-busy={submit.isPending}>
      {summaryError &&
        (unavailable && !clientValidation.error ? (
          <SubmissionUnavailable error={unavailable} catalogue={catalogue} />
        ) : (
          <SubmissionErrors error={summaryError} />
        ))}
      <Form
        src={form.spec}
        options={formOptions}
        onFormReady={(instance) => {
          formRef.current = instance as unknown as FormInstance;
        }}
        onSubmitError={clientValidation.onSubmitError}
        onSubmit={(submission: { data: Record<string, unknown> }) => {
          if (submit.isPending) return;
          clientValidation.clear();
          submit.mutate(
            {
              formSpecVersion: spec.version,
              answers: submission.data,
              // Files chosen before the applicant changed their answer to one
              // that asks for none stay behind.
              documents: documentsSlot ? documents : [],
            },
            {
              onError: () => formRef.current?.emit("cancelSubmit"),
            },
          );
        }}
      />
      {documentsSlot &&
        createPortal(
          <BusPassV2Documents
            files={documents}
            onChange={setDocuments}
            disabled={submit.isPending}
            hasIntro={form.hasDocumentsIntro}
          />,
          documentsSlot,
        )}
      <output className={styles.submittingRegion}>
        {submit.isPending && (
          <div className={styles.submitting}>
            <ProgressCircle
              isIndeterminate
              size="small"
              aria-label="Submitting your request"
            />
            <p>
              <strong>Your request is being submitted.</strong> This can take up
              to a minute. Please stay on this page until you see your
              confirmation.
            </p>
          </div>
        )}
      </output>
    </section>
  );
}
