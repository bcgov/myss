// The caller's effective roles, as MyssAdminApi computed them for
// GET /v1/auth/me. The session seam stays token-only, so roles are asked for
// where they matter. Fails closed: no answer yet, or a failed one, is no roles.

import { useSession } from "./useSession";
import { useMe } from "./useMe";

/** The roles that may review applications, as the API's WorkerWithIdir policy has them. */
export const REVIEW_ROLES = ["WORKER", "ADMIN"] as const;

/** The role that may manage forms, as the API's AdminWithIdir policy has it. */
export const ADMIN_ROLES = ["ADMIN"] as const;

/** The roles that may open ID documents, as the API's IdDocumentReaderWithIdir policy has them. */
export const ID_READ_ROLES = ["APPLICANT_OVERRIDE", "REVIEWER", "ADMIN"] as const;

export interface Roles {
    roles: string[];
    /** True while a signed-in caller's roles are still being fetched. */
    isLoading: boolean;
    /** True when the roles could not be fetched, so none are known. */
    isError: boolean;
    /** True when the caller holds a role that may review applications. */
    canReview: boolean;
    /** True when the caller may manage forms, form messages and eligibility rates. */
    canManageForms: boolean;
    /** True when the caller may open ID documents (AO, REVIEWER or ADMIN). */
    canReadIdDocuments: boolean;
}

export function useRoles(): Roles {
    const { isAuthenticated, user } = useSession();
    const me = useMe(isAuthenticated, user?.sub);
    const roles = me.data?.roles ?? [];
    return {
        roles,
        isLoading: isAuthenticated && me.isPending,
        isError: isAuthenticated && me.isError && me.data === undefined,
        canReview: holdsAny(roles, REVIEW_ROLES),
        canManageForms: holdsAny(roles, ADMIN_ROLES),
        canReadIdDocuments: holdsAny(roles, ID_READ_ROLES),
    };
}

function holdsAny(roles: string[], allowed: readonly string[]): boolean {
    return roles.some((role) => allowed.includes(role));
}
