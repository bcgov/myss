import type { ReactNode } from "react";
import { StatusPill } from "@myss/web-common/components";

import LatestUpdates from "./LatestUpdates";
import styles from "./Overview.module.css";
import { actorName, formatWhen } from "./labels";
import type { WorkspacePayload } from "@/hooks/useAssessment";

const NOT_PROVIDED = "Not provided";

function Field({
  term,
  children,
}: Readonly<{ term: string; children: ReactNode }>) {
  return (
    <div className={styles.field}>
      <dt>{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function submittedBy(workspace: WorkspacePayload): string {
  const by = workspace.submittedBy;
  return by.kind === "WORKER"
    ? `by ${actorName(by)}, on the applicant's behalf`
    : `by ${actorName(by)}`;
}

/** The applicant's contact details, the case's status, and Latest Updates. */
export default function Overview({
  workspace,
}: Readonly<{ workspace: WorkspacePayload }>) {
  const { contact } = workspace;
  const method =
    contact.method === "PHONE"
      ? "Phone"
      : contact.method === "EMAIL"
        ? "Email"
        : null;
  return (
    <section aria-labelledby="assessment-overview-heading">
      <h2 id="assessment-overview-heading" className={styles.heading}>
        Overview
      </h2>
      <div className={styles.groups}>
        <section aria-labelledby="assessment-contact-heading">
          <h3 id="assessment-contact-heading">Contact</h3>
          <dl className={styles.list}>
            <Field term="Name">{contact.name ?? NOT_PROVIDED}</Field>
            <Field term="Contact type">{method ?? NOT_PROVIDED}</Field>
            <Field
              term={
                contact.method === "EMAIL"
                  ? "Email"
                  : contact.method === "PHONE"
                    ? "Phone number"
                    : "Phone number or email"
              }
            >
              {contact.value ?? NOT_PROVIDED}
            </Field>
          </dl>
        </section>
        <section aria-labelledby="assessment-status-heading">
          <h3 id="assessment-status-heading">Status</h3>
          <dl className={styles.list}>
            <Field term="Status">
              <StatusPill status={workspace.status} />
            </Field>
            <Field term="Submitted">
              {formatWhen(workspace.submittedAt)}, {submittedBy(workspace)}
            </Field>
            <Field term="Updated">{formatWhen(workspace.updatedAt)}</Field>
            <Field term="Assigned to">
              {workspace.assignee
                ? `${workspace.assignee}${workspace.assignedToMe ? " (me)" : ""}`
                : "Not assigned"}
            </Field>
          </dl>
        </section>
      </div>
      <LatestUpdates updates={workspace.updates} />
    </section>
  );
}
