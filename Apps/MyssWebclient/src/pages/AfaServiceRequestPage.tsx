import { Link, useParams } from "react-router";

import { AFA_FORM_SPEC_ID } from "@/hooks/useIntake";
import { paths } from "@/routes/paths";
import ApplicationForm from "@/widgets/intake/ApplicationForm";
import styles from "./DashboardPage.module.css";

/** AFA detail: the form is editable only while the request is a draft. */
export default function AfaServiceRequestPage() {
  const { id } = useParams<{ id: string }>();

  return (
    <div className={styles.page}>
      <nav aria-label="Breadcrumb">
        <Link to={paths.serviceRequests}>Service Requests</Link>
      </nav>
      <h1 className={styles.flushTitle}>Application for Assistance</h1>
      {/* In ordinary flow, as on the dashboard's application page: the page's
          flex column would stretch Withdraw to its width and add its gap to
          the spacing the form's own parts already have. */}
      <div>
        <ApplicationForm
          applicationId={id!}
          expectedFormSpecId={AFA_FORM_SPEC_ID}
        />
      </div>
    </div>
  );
}
