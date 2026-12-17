/** Shown when /auth/me failed: the caller's roles are unknown, not absent. */
export default function RolesUnavailable() {
    return (
        <p role="alert">
            Your access could not be checked. Reload the page to try again.
        </p>
    );
}
