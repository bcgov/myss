import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { MemoryRouter } from "react-router";

import type { Roles } from "@/auth/useRoles";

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

import AdminPage from "./AdminPage";

function renderPage() {
    return render(
        <MemoryRouter>
            <AdminPage />
        </MemoryRouter>,
    );
}

describe("AdminPage", () => {
    beforeEach(() => {
        roles.roles = [];
        roles.isLoading = false;
        roles.isError = false;
        roles.canReview = false;
        roles.canManageForms = false;
    });

    it("links to form management for an administrator", async () => {
        roles.roles = ["ADMIN"];
        roles.canManageForms = true;

        const screen = await renderPage();

        await expect
            .element(
                screen.getByRole("heading", {
                    level: 1,
                    name: "Administration",
                }),
            )
            .toBeVisible();
        await expect.element(screen.getByText("Form management")).toBeVisible();
        await expect
            .element(screen.getByRole("link", { name: "Form management" }))
            .toHaveAttribute("href", "/form-management");
    });

    it("offers the review queue to a caller who may review", async () => {
        roles.roles = ["WORKER"];
        roles.canReview = true;

        const screen = await renderPage();

        await expect
            .element(screen.getByRole("link", { name: "Applications to review" }))
            .toHaveAttribute("href", "/applications");
        await expect
            .element(screen.getByRole("link", { name: "Worker override" }))
            .toHaveAttribute("href", "/worker-override");
        await expect
            .element(
                screen.getByRole("link", {
                    name: "Unsubmitted IA applications",
                }),
            )
            .toHaveAttribute("href", "/worker-override/drafts");
        await expect
            .element(screen.getByRole("link", { name: "Search for clients" }))
            .toHaveAttribute("href", "/support/clients");
    });

    it("does not offer form management to a worker", async () => {
        roles.roles = ["WORKER"];
        roles.canReview = true;

        const screen = await renderPage();

        await expect
            .element(screen.getByRole("link", { name: "Applications to review" }))
            .toBeVisible();
        await expect
            .element(screen.getByText("Form management"))
            .not.toBeInTheDocument();
    });

    it("explains that nothing is assigned to an IDIR user without a role", async () => {
        const screen = await renderPage();

        await expect
            .element(screen.getByRole("status"))
            .toHaveTextContent(/No administration function is assigned/);
        await expect
            .element(screen.getByText("Form management"))
            .not.toBeInTheDocument();
    });

    it("says the access could not be checked, not that nothing is assigned, when /auth/me fails", async () => {
        roles.isError = true;

        const screen = await renderPage();

        await expect
            .element(screen.getByRole("alert"))
            .toHaveTextContent(/could not be checked/);
        await expect
            .element(screen.getByText(/No administration function/))
            .not.toBeInTheDocument();
    });

    it("does not say nothing is assigned while the roles are still loading", async () => {
        roles.isLoading = true;

        const screen = await renderPage();

        await expect
            .element(screen.getByText(/No administration function/))
            .not.toBeInTheDocument();
    });

    it("does not offer the review queue to an IDIR user without the worker role", async () => {
        const screen = await renderPage();

        await expect
            .element(screen.getByText("Applications to review"))
            .not.toBeInTheDocument();
        await expect
            .element(screen.getByText("Worker override"))
            .not.toBeInTheDocument();
        await expect
            .element(screen.getByText("Unsubmitted IA applications"))
            .not.toBeInTheDocument();
        await expect
            .element(screen.getByText("Search for clients"))
            .not.toBeInTheDocument();
    });
});
