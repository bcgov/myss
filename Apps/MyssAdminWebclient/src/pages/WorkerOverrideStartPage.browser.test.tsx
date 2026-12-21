import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useParams } from "react-router";
import { render } from "vitest-browser-react";
import { afterEach, describe, expect, it, vi } from "vitest";

import WorkerOverrideStartPage from "./WorkerOverrideStartPage";

// Where a worker starts a worker override application (MYSS-321): the worker
// enters the client's details (MYSS-392), and starting makes a draft with them
// and opens it by its link.

const ID = "11111111-2222-3333-4444-555555555555";

function json(status: number, body: unknown) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

function Opened() {
    const { id } = useParams<{ id: string }>();
    return <p>Opened draft {id}</p>;
}

function renderPage() {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    return render(
        <QueryClientProvider client={queryClient}>
            <MemoryRouter initialEntries={["/worker-override"]}>
                <Routes>
                    <Route
                        path="/worker-override"
                        element={<WorkerOverrideStartPage />}
                    />
                    <Route path="/worker-override/:id" element={<Opened />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>,
    );
}

/** Fills in the client's details. Synthetic: the SIN passes Luhn and belongs to no one. */
async function fillClient(screen: Awaited<ReturnType<typeof renderPage>>) {
    await screen.getByRole("textbox", { name: /First name/ }).fill("Ada");
    await screen.getByRole("textbox", { name: /Last name/ }).fill("Lovelace");
    await screen.getByRole("textbox", { name: /Email/ }).fill("ada@example.com");
    await screen
        .getByRole("textbox", { name: /Phone number/ })
        .fill("(250) 555-0199");
    await screen
        .getByRole("textbox", { name: /Date of birth/ })
        .fill("1990-01-01");
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe("WorkerOverrideStartPage", () => {
    it("starts a draft with the client's details and opens it", async () => {
        const fetchMock = vi
            .spyOn(window, "fetch")
            .mockResolvedValue(
                json(201, { payload: { id: ID, status: "DRAFT", version: 1 } }),
            );
        const screen = await renderPage();

        await fillClient(screen);
        await screen
            .getByRole("button", { name: "Start an application" })
            .click();

        await expect
            .element(screen.getByText(`Opened draft ${ID}`))
            .toBeVisible();
        const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
        expect(url).toMatch(/\/v1\/intake\/worker-override\/applications$/);
        expect(init.method).toBe("POST");
        // No SIN entered: sent as null, which the API allows.
        expect(JSON.parse(init.body as string)).toEqual({
            firstName: "Ada",
            lastName: "Lovelace",
            email: "ada@example.com",
            phone: "(250) 555-0199",
            dateOfBirth: "1990-01-01",
            sin: null,
        });
    });

    it("puts the API's field errors on the fields and stays put", async () => {
        vi.spyOn(window, "fetch").mockResolvedValue(
            json(422, {
                payload: [
                    {
                        field: "dateOfBirth",
                        keyword: "FORM.DATE.INVALID",
                        message: "Enter a valid date.",
                    },
                ],
            }),
        );
        const screen = await renderPage();

        await fillClient(screen);
        await screen
            .getByRole("button", { name: "Start an application" })
            .click();

        await expect
            .element(screen.getByText("Enter a valid date."))
            .toBeVisible();
        await expect
            .element(screen.getByRole("textbox", { name: /Date of birth/ }))
            .toHaveAttribute("aria-invalid", "true");
        await expect
            .element(screen.getByText(/Opened draft/))
            .not.toBeInTheDocument();
    });

    it("says when the form has not been published", async () => {
        vi.spyOn(window, "fetch").mockResolvedValue(
            json(404, { keyword: "INTAKE.APPLICATION.SPEC_NOT_PUBLISHED" }),
        );
        const screen = await renderPage();

        await fillClient(screen);
        await screen
            .getByRole("button", { name: "Start an application" })
            .click();

        await expect
            .element(screen.getByRole("alert"))
            .toHaveTextContent(
                "The worker override form has not been published yet.",
            );
    });
});
