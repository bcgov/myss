import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    isAuthenticated: true,
    me: {
        data: undefined as { roles: string[] } | undefined,
        isPending: true,
        isError: false,
    },
}));

vi.mock("./useSession", () => ({
    useSession: () => ({
        isAuthenticated: state.isAuthenticated,
        user: { sub: "idir-user" },
    }),
}));

vi.mock("./useMe", () => ({
    useMe: () => state.me,
}));

import { useRoles } from "./useRoles";

describe("useRoles", () => {
    beforeEach(() => {
        state.isAuthenticated = true;
        state.me = { data: undefined, isPending: true, isError: false };
    });

    it("is loading while a signed-in caller's roles are on their way, and grants nothing yet", () => {
        expect(useRoles()).toEqual({
            roles: [],
            isLoading: true,
            isError: false,
            canReview: false,
            canManageForms: false,
            canReadIdDocuments: false,
        });
    });

    it("is not loading for a signed-out caller (the query never runs)", () => {
        state.isAuthenticated = false;

        expect(useRoles().isLoading).toBe(false);
    });

    it("reports a failed /auth/me as an error, and grants nothing", () => {
        state.me = { data: undefined, isPending: false, isError: true };

        expect(useRoles()).toMatchObject({
            isLoading: false,
            isError: true,
            canReview: false,
            canManageForms: false,
        });
    });

    it("keeps the roles it has when a later refetch fails", () => {
        state.me = { data: { roles: ["ADMIN"] }, isPending: false, isError: true };

        expect(useRoles()).toMatchObject({ isError: false, canManageForms: true });
    });

    it.each([["WORKER"], ["ADMIN"]])("lets %s review, as the API's WorkerWithIdir policy does", (role) => {
        state.me = { data: { roles: [role] }, isPending: false, isError: false };

        expect(useRoles().canReview).toBe(true);
    });

    it("lets only ADMIN manage forms, as the API's AdminWithIdir policy does", () => {
        state.me = { data: { roles: ["ADMIN"] }, isPending: false, isError: false };
        expect(useRoles().canManageForms).toBe(true);

        state.me = { data: { roles: ["WORKER"] }, isPending: false, isError: false };
        expect(useRoles().canManageForms).toBe(false);

        state.me = { data: { roles: [] }, isPending: false, isError: false };
        expect(useRoles().canManageForms).toBe(false);
    });

    it("does not let CLIENT, or no role, review", () => {
        state.me = { data: { roles: ["CLIENT"] }, isPending: false, isError: false };
        expect(useRoles().canReview).toBe(false);

        state.me = { data: { roles: [] }, isPending: false, isError: false };
        expect(useRoles().canReview).toBe(false);
    });

    it.each([["APPLICANT_OVERRIDE"], ["REVIEWER"]])(
        "lets %s open ID documents, as the API's IdDocumentReaderWithIdir policy does",
        (role) => {
            state.me = { data: { roles: ["WORKER", role] }, isPending: false, isError: false };

            expect(useRoles().canReadIdDocuments).toBe(true);
        },
    );

    it("lets ADMIN open ID documents on its own", () => {
        state.me = { data: { roles: ["ADMIN"] }, isPending: false, isError: false };

        expect(useRoles().canReadIdDocuments).toBe(true);
    });

    it("does not let a plain WORKER open ID documents", () => {
        state.me = { data: { roles: ["WORKER"] }, isPending: false, isError: false };

        expect(useRoles().canReadIdDocuments).toBe(false);
    });
});
