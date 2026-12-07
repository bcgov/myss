import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-react";
import { MemoryRouter, Route, Routes } from "react-router";

import type { Session } from "@/auth/useSession";
import "@bcgov/design-tokens/css/variables.css";
import "@/index.css";

const session = vi.hoisted(
    () =>
        ({
            user: undefined,
            isAuthenticated: true,
            isLoading: false,
            login: vi.fn(),
            logout: vi.fn(),
        }) as Session,
);

vi.mock("@/auth/useSession", () => ({
    useSession: () => session,
}));
// The token bridge and idle timer have their own tests; here they only need
// to be inert.
vi.mock("@/auth/useApiAuth", () => ({ useApiAuth: () => undefined }));
vi.mock("@/auth/useIdleLogout", () => ({
    useIdleLogout: () => ({ warning: false, extendSession: vi.fn() }),
}));

import App from "./App";

function renderApp() {
    return render(
        <MemoryRouter>
            <Routes>
                <Route path="/" element={<App />}>
                    <Route index element={<p>Page</p>} />
                </Route>
            </Routes>
        </MemoryRouter>,
    );
}

describe("App header", () => {
    let initial = { width: 0, height: 0 };

    beforeEach(() => {
        initial = { width: window.innerWidth, height: window.innerHeight };
    });

    afterEach(async () => {
        await page.viewport(initial.width, initial.height);
    });

    it("shows the title beside Sign out on a desktop", async () => {
        await page.viewport(1280, 800);
        const screen = await renderApp();

        await expect
            .element(screen.getByRole("button", { name: "Sign out" }))
            .toBeVisible();
        await expect
            .element(
                screen.getByText("My Self Serve Administration", {
                    exact: true,
                }),
            )
            .toBeVisible();
    });

    it("drops the title on a phone, so the header fits the screen", async () => {
        await page.viewport(320, 640);
        const screen = await renderApp();

        await expect
            .element(screen.getByRole("button", { name: "Sign out" }))
            .toBeVisible();
        await expect
            .element(
                screen.getByText("My Self Serve Administration", {
                    exact: true,
                }),
            )
            .not.toBeVisible();
        const root = document.documentElement;
        expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    });
});
