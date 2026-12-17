namespace Myss.AdminApi.Configuration
{
    using Microsoft.Extensions.DependencyInjection;
    using Myss.Common.Auth;

    /// <summary>Authorization policy names used by <c>[Authorize(Policy = ...)]</c>.</summary>
    public static class MyssPolicies
    {
        /// <summary>
        /// Form management (the form editor, form messages and the rates editor): the
        /// ADMIN role and a government (IDIR) identity.
        /// </summary>
        public const string AdminWithIdir = "AdminWithIdir";

        /// <summary>
        /// Worker endpoints (application review, stored submissions, the bus pass PDF):
        /// the WORKER or ADMIN role and a government (IDIR) identity. Moved from MyssApi
        /// with those endpoints, unchanged.
        /// </summary>
        public const string WorkerWithIdir = "WorkerWithIdir";

        /// <summary>
        /// Uploading an applicant's ID documents on a worker override application: the
        /// APPLICANT_OVERRIDE or ADMIN role and a government (IDIR) identity.
        /// </summary>
        public const string IdDocumentUploaderWithIdir = "IdDocumentUploaderWithIdir";

        /// <summary>
        /// Reading ID documents: the APPLICANT_OVERRIDE, REVIEWER or ADMIN role and a
        /// government (IDIR) identity.
        /// </summary>
        public const string IdDocumentReaderWithIdir = "IdDocumentReaderWithIdir";
    }

    /// <summary>
    /// Who may do what with ID documents. Shared by the policies above and by the
    /// review download, which serves ID documents next to ordinary ones and so checks
    /// the role itself.
    /// </summary>
    public static class IdDocumentRoles
    {
        /// <summary>The roles that may upload ID documents.</summary>
        public static readonly string[] Upload = [MyssRoles.ApplicantOverride, MyssRoles.Admin];

        /// <summary>The roles that may download ID documents.</summary>
        public static readonly string[] Read = [MyssRoles.ApplicantOverride, MyssRoles.Reviewer, MyssRoles.Admin];
    }

    /// <summary>
    /// Registers the admin API's authorization policies.
    /// <para>
    /// Policies are evaluated against the flattened claims produced by
    /// <see cref="KeycloakClaims"/>, so they are identical under Option 1 and Option 2.
    /// </para>
    /// </summary>
    public static class AuthorizationPolicies
    {
        /// <summary>Adds the admin API's authorization policies to the service collection.</summary>
        /// <param name="services">The service collection.</param>
        /// <returns>The service collection, for chaining.</returns>
        public static IServiceCollection AddMyssAuthorization(this IServiceCollection services)
        {
            services
                .AddAuthorizationBuilder()
                .AddPolicy(
                    MyssPolicies.AdminWithIdir,
                    policy => policy
                        .RequireAuthenticatedUser()
                        .RequireRole(MyssRoles.Admin)
                        .RequireClaim(KeycloakClaims.IdirUsernameClaimType))
                .AddPolicy(
                    MyssPolicies.WorkerWithIdir,
                    policy => policy
                        .RequireAuthenticatedUser()
                        .RequireRole(MyssRoles.Worker, MyssRoles.Admin)
                        .RequireClaim(KeycloakClaims.IdirUsernameClaimType))
                .AddPolicy(
                    MyssPolicies.IdDocumentUploaderWithIdir,
                    policy => policy
                        .RequireAuthenticatedUser()
                        .RequireRole(IdDocumentRoles.Upload)
                        .RequireClaim(KeycloakClaims.IdirUsernameClaimType))
                .AddPolicy(
                    MyssPolicies.IdDocumentReaderWithIdir,
                    policy => policy
                        .RequireAuthenticatedUser()
                        .RequireRole(IdDocumentRoles.Read)
                        .RequireClaim(KeycloakClaims.IdirUsernameClaimType));

            return services;
        }
    }
}
