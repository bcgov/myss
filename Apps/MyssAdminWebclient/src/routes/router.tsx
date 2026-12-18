import { createBrowserRouter } from "react-router";
import { AuthCallbackPage } from "@myss/web-common/components";

import App from "@/App";
import AdminPage from "@/pages/AdminPage";
import FormManagementPage from "@/pages/FormManagementPage";
import FormEditorPage from "@/pages/FormEditorPage";
import FormFromJsonPage from "@/pages/FormFromJsonPage";
import FormMessagesPage from "@/pages/FormMessagesPage";
import FormMessagePage from "@/pages/FormMessagePage";
import SignedOutPage from "@/pages/SignedOutPage";
import ApplicationsPage from "@/pages/ApplicationsPage";
import ApplicationReviewPage from "@/pages/ApplicationReviewPage";
import ApplicationAssessmentPage from "@/pages/ApplicationAssessmentPage";
import WorkerOverrideStartPage from "@/pages/WorkerOverrideStartPage";
import WorkerOverridePage from "@/pages/WorkerOverridePage";
import WorkerOverrideDraftsPage from "@/pages/WorkerOverrideDraftsPage";
import ClientSearchPage from "@/pages/ClientSearchPage";
import RequireAdmin from "@/auth/RequireAdmin";
import RequireWorker from "@/auth/RequireWorker";
import RequireIdir from "@/auth/RequireIdir";
import { paths } from "@/routes/paths";

// App is the shared layout (header + app-wide auth concerns). Every page but
// the OIDC callback and the signed-out page needs an IDIR sign-in; form
// management also needs the ADMIN role, and the application review and worker
// override pages the worker role. The API enforces the same rules.
export const router = createBrowserRouter([
    {
        path: paths.home,
        element: <App />,
        children: [
            {
                path: paths.authCallback,
                element: <AuthCallbackPage fallbackPath={paths.home} />,
            },
            { path: paths.signedOut, element: <SignedOutPage /> },
            {
                index: true,
                element: (
                    <RequireIdir>
                        <AdminPage />
                    </RequireIdir>
                ),
            },
            {
                path: paths.formManagement,
                element: (
                    <RequireIdir>
                        <RequireAdmin>
                            <FormManagementPage />
                        </RequireAdmin>
                    </RequireIdir>
                ),
            },
            {
                path: paths.formEditor,
                element: (
                    <RequireIdir>
                        <RequireAdmin>
                            <FormEditorPage />
                        </RequireAdmin>
                    </RequireIdir>
                ),
            },
            {
                path: paths.formFromJson,
                element: (
                    <RequireIdir>
                        <RequireAdmin>
                            <FormFromJsonPage />
                        </RequireAdmin>
                    </RequireIdir>
                ),
            },
            {
                path: paths.formMessages,
                element: (
                    <RequireIdir>
                        <RequireAdmin>
                            <FormMessagesPage />
                        </RequireAdmin>
                    </RequireIdir>
                ),
            },
            {
                path: paths.formMessage,
                element: (
                    <RequireIdir>
                        <RequireAdmin>
                            <FormMessagePage />
                        </RequireAdmin>
                    </RequireIdir>
                ),
            },
            {
                path: paths.applications,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <ApplicationsPage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
            {
                path: paths.application,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <ApplicationReviewPage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
            {
                path: paths.applicationAssessment,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <ApplicationAssessmentPage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
            {
                path: paths.workerOverride,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <WorkerOverrideStartPage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
            {
                path: paths.workerOverrideDrafts,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <WorkerOverrideDraftsPage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
            {
                path: paths.workerOverrideApplication,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <WorkerOverridePage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
            {
                path: paths.clientSearch,
                element: (
                    <RequireIdir>
                        <RequireWorker>
                            <ClientSearchPage />
                        </RequireWorker>
                    </RequireIdir>
                ),
            },
        ],
    },
]);
