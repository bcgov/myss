import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { MemoryRouter, Route, Routes } from "react-router";

import type { Roles } from "@/auth/useRoles";
import { paths } from "@/routes/paths";

// RequireAdmin sits inside RequireIdir, which owns sign-in; this guard only
// decides on the roles MyssAdminApi reports for /auth/me.
const roles = vi.hoisted(
    () =>
        ({
            roles: [],
            isLoading: false,
            isError: false,
            canReview: false,
            canManageForms: false,
            canReadIdDocuments: false,
        }) as Roles,
);

vi.mock("@/auth/useRoles", () => ({
    useRoles: () => roles,
}));

import RequireAdmin from "./RequireAdmin";

function renderGuard() {
    return render(
        <MemoryRouter initialEntries={[paths.formManagement]}>
            <Routes>
                <Route path={paths.home} element={<p>Admin landing</p>} />
                <Route
                    path={paths.formManagement}
                    element={
                        <RequireAdmin>
                            <p>Form list</p>
                        </RequireAdmin>
                    }
                />
            </Routes>
        </MemoryRouter>,
    );
}

describe("RequireAdmin", () => {
    beforeEach(() => {
        roles.roles = [];
        roles.isLoading = false;
        roles.isError = false;
        roles.canManageForms = false;
    });

    it("keeps waiting while the roles are still being fetched", async () => {
        // Deciding before /auth/me answers would turn a real administrator away.
        roles.isLoading = true;

        const screen = await renderGuard();

        await expect.element(screen.getByText("Loading…")).toBeInTheDocument();
        await expect
            .element(screen.getByText("Form list"))
            .not.toBeInTheDocument();
    });

    it("says the access could not be checked when /auth/me fails, instead of naming a missing role", async () => {
        roles.isError = true;

        const screen = await renderGuard();

        await expect
            .element(screen.getByRole("alert"))
            .toHaveTextContent(/could not be checked/);
        await expect
            .element(screen.getByText(/System administrator role/))
            .not.toBeInTheDocument();
        await expect
            .element(screen.getByText("Form list"))
            .not.toBeInTheDocument();
    });

    it("explains, without redirecting, to an IDIR user without the administrator role", async () => {
        roles.roles = [];

        const screen = await renderGuard();

        await expect
            .element(screen.getByRole("alert"))
            .toHaveTextContent(/System administrator role/);
        await expect
            .element(screen.getByRole("link", { name: "Back to Administration" }))
            .toHaveAttribute("href", paths.home);
        await expect
            .element(screen.getByText("Form list"))
            .not.toBeInTheDocument();
    });

    it("renders children for an administrator", async () => {
        roles.roles = ["ADMIN"];
        roles.canManageForms = true;

        const screen = await renderGuard();

        await expect
            .element(screen.getByText("Form list"))
            .toBeInTheDocument();
    });
});
