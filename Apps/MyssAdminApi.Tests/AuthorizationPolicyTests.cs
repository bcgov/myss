namespace Myss.AdminApi.Tests
{
    using System.Security.Claims;
    using System.Threading.Tasks;
    using Microsoft.AspNetCore.Authorization;
    using Microsoft.Extensions.DependencyInjection;
    using Myss.AdminApi.Configuration;
    using Xunit;
    using Myss.Common.Auth;

    /// <summary>
    /// The admin API policies evaluated directly through <see cref="IAuthorizationService"/>,
    /// which is the same evaluation <c>[Authorize(Policy = ...)]</c> performs — without
    /// needing a live endpoint or a real token.
    /// </summary>
    public class AuthorizationPolicyTests
    {
        private static readonly IAuthorizationService AuthorizationService = BuildService();

        private static IAuthorizationService BuildService()
        {
            var services = new ServiceCollection();
            services.AddLogging();
            services.AddMyssAuthorization();
            return services.BuildServiceProvider().GetRequiredService<IAuthorizationService>();
        }

        private static ClaimsPrincipal User(params Claim[] claims) =>
            new(new ClaimsIdentity(claims, "test", "sub", KeycloakClaims.RolesClaimType));

        private static ClaimsPrincipal WithRoles(params string[] roles)
        {
            var claims = new Claim[roles.Length];
            for (int i = 0; i < roles.Length; i++)
            {
                claims[i] = new Claim(KeycloakClaims.RolesClaimType, roles[i]);
            }

            return User(claims);
        }

        private static Task<AuthorizationResult> Evaluate(ClaimsPrincipal user, string policy) =>
            AuthorizationService.AuthorizeAsync(user, resource: null, policy);

        [Fact]
        public async Task AdminWithIdirRejectsAnonymous()
        {
            var anonymous = new ClaimsPrincipal(new ClaimsIdentity());

            Assert.False((await Evaluate(anonymous, MyssPolicies.AdminWithIdir)).Succeeded);
        }

        [Fact]
        public async Task AdminWithIdirRequiresBothTheRoleAndTheIdirClaim()
        {
            var admin = User(
                new Claim(KeycloakClaims.RolesClaimType, MyssRoles.Admin),
                new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));

            Assert.True((await Evaluate(admin, MyssPolicies.AdminWithIdir)).Succeeded);
        }

        [Fact]
        public async Task AdminWithIdirRejectsAnIdirUserWithoutTheRole()
        {
            var idirOnly = User(new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));

            Assert.False((await Evaluate(idirOnly, MyssPolicies.AdminWithIdir)).Succeeded);
        }

        [Fact]
        public async Task AdminWithIdirRejectsAWorker()
        {
            var worker = User(
                new Claim(KeycloakClaims.RolesClaimType, MyssRoles.Worker),
                new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));

            Assert.False((await Evaluate(worker, MyssPolicies.AdminWithIdir)).Succeeded);
        }

        [Fact]
        public async Task AdminWithIdirRejectsTheAdminRoleWithoutAnIdirIdentity()
        {
            Assert.False((await Evaluate(WithRoles(MyssRoles.Admin), MyssPolicies.AdminWithIdir)).Succeeded);
        }

        [Fact]
        public async Task AdminWithIdirRejectsAnAuthenticatedCitizen()
        {
            Assert.False((await Evaluate(WithRoles(MyssRoles.Client), MyssPolicies.AdminWithIdir)).Succeeded);
        }

        [Fact]
        public async Task WorkerWithIdirRequiresBothTheRoleAndTheIdirClaim()
        {
            var withIdir = User(
                new Claim(KeycloakClaims.RolesClaimType, MyssRoles.Worker),
                new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));

            Assert.True((await Evaluate(withIdir, MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Fact]
        public async Task WorkerWithIdirRejectsAWorkerWithoutAnIdirIdentity()
        {
            // The hardening control: role alone is not enough.
            Assert.False(
                (await Evaluate(WithRoles(MyssRoles.Worker), MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Fact]
        public async Task WorkerWithIdirRejectsAClientEvenWithAnIdirClaim()
        {
            var clientWithIdir = User(
                new Claim(KeycloakClaims.RolesClaimType, MyssRoles.Client),
                new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));

            Assert.False((await Evaluate(clientWithIdir, MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Fact]
        public async Task WorkerWithIdirRejectsAnonymous()
        {
            var anonymous = new ClaimsPrincipal(new ClaimsIdentity());

            Assert.False((await Evaluate(anonymous, MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Fact]
        public async Task WorkerWithIdirRejectsAnIdirUserWithoutAStaffRole()
        {
            // The worker endpoints hold citizens' answers and need WORKER or ADMIN.
            var idirOnly = User(new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));

            Assert.False((await Evaluate(idirOnly, MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Fact]
        public async Task RolesFlattenedFromARealTokenShapeSatisfyWorkerWithIdir()
        {
            // Nested Keycloak claim -> MapInto -> policy, as in MyssApi.
            var principal = User(
                new Claim("realm_access", """{"roles":["WORKER"]}"""),
                new Claim(KeycloakClaims.IdirUsernameClaimType, "AJONES"));
            KeycloakClaims.MapInto(principal, "sdpr-my-ss-6498");

            Assert.True((await Evaluate(principal, MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Theory]
        [InlineData("alice", false)]
        [InlineData("worker", true)]
        [InlineData("admin", true)]
        [InlineData("idironly", false)]
        [InlineData("workernoidir", false)]
        public async Task MockPersonasAuthorizeWorkerWithIdirAsExpected(string persona, bool expected)
        {
            var principal = MockAuthenticationHandler.BuildPrincipal(
                MockAuthenticationHandler.Personas[persona]);

            Assert.Equal(expected, (await Evaluate(principal, MyssPolicies.WorkerWithIdir)).Succeeded);
        }

        [Theory]
        [InlineData("alice", false)]
        [InlineData("worker", false)]
        [InlineData("admin", true)]
        [InlineData("idironly", false)]
        [InlineData("workernoidir", false)]
        public async Task MockPersonasAuthorizeAdminWithIdirAsExpected(string persona, bool expected)
        {
            var principal = MockAuthenticationHandler.BuildPrincipal(
                MockAuthenticationHandler.Personas[persona]);

            Assert.Equal(expected, (await Evaluate(principal, MyssPolicies.AdminWithIdir)).Succeeded);
        }
    }
}
