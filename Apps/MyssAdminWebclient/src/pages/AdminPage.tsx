import { Link } from "react-router";

import RolesUnavailable from "@/auth/RolesUnavailable";
import { useRoles } from "@/auth/useRoles";
import { paths } from "@/routes/paths";
import pageStyles from "./Page.module.css";
import styles from "./AdminPage.module.css";

// The landing page lists what the signed-in user may use: form management for
// an administrator, and the review, worker override and search pages for a
// caller who may review. The roles come from /auth/me, so the links appear
// once they have arrived; the pages check again (RequireAdmin, RequireWorker),
// and the API is the real gate.
export default function AdminPage() {
    const { canReview, canManageForms, isLoading, isError } = useRoles();
    const hasNothing = !isLoading && !isError && !canReview && !canManageForms;

    return (
        <div className={pageStyles.page}>
            <header className={styles.heading}>
                <p className={styles.eyebrow}>My Self Serve</p>
                <h1>Administration</h1>
            </header>

            <section aria-labelledby="admin-capabilities">
                <h2 id="admin-capabilities" className={styles.sectionTitle}>
                    Admin capabilities
                </h2>
                <ul className={styles.capabilityList}>
                    {canReview && (
                        <li className={styles.capabilityItem}>
                            <Link to={paths.applications}>
                                Applications to review
                            </Link>
                        </li>
                    )}
                    {canReview && (
                        <li className={styles.capabilityItem}>
                            <Link to={paths.workerOverride}>
                                Worker override
                            </Link>
                        </li>
                    )}
                    {canReview && (
                        <li className={styles.capabilityItem}>
                            <Link to={paths.workerOverrideDrafts}>
                                Unsubmitted IA applications
                            </Link>
                        </li>
                    )}
                    {canReview && (
                        <li className={styles.capabilityItem}>
                            <Link to={paths.clientSearch}>
                                Search for clients
                            </Link>
                        </li>
                    )}
                    {canManageForms && (
                        <li className={styles.capabilityItem}>
                            <Link to={paths.formManagement}>
                                Form management
                            </Link>
                        </li>
                    )}
                </ul>
                {isError && <RolesUnavailable />}
                {hasNothing && (
                    <p role="status">
                        No administration function is assigned to your
                        account. Ask your ministry access administrator for
                        the role you need.
                    </p>
                )}
            </section>
        </div>
    );
}
