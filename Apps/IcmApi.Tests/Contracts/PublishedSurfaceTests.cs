namespace Icm.Api.Tests.Contracts
{
    using System.Reflection;
    using Icm.Api.Repositories;

    /// <summary>
    /// Guards the assembly's published surface.
    /// </summary>
    /// <remarks>
    /// The encapsulation this library relies on is one keyword per file, and a keyword is
    /// easy to get wrong — a wire model that quietly becomes <c>public</c> is a boundary
    /// gone, and nothing else would notice. This turns the rule into something that fails.
    /// </remarks>
    public class PublishedSurfaceTests
    {
        private static readonly Assembly Library = typeof(IServiceRequestRepository).Assembly;

        [Fact]
        public void OnlyModelsRepositoriesAndServicesAreExported()
        {
            string[] exported = [.. Library.GetExportedTypes()
                .Select(type => type.FullName!)
                .Order(StringComparer.Ordinal)];

            // Written out rather than pattern-matched, so widening the surface means saying
            // so here — which is the moment to ask whether it should be widened at all.
            string[] expected =
            [
                "Icm.Api.Models.AccessToken",
                "Icm.Api.Models.Activity",
                "Icm.Api.Models.ActivityInput",
                "Icm.Api.Models.ActivityPage",
                "Icm.Api.Models.ActivityPlan",
                "Icm.Api.Models.ActivityPlanInput",
                "Icm.Api.Models.ActivityPlanPage",
                "Icm.Api.Models.ActivityPlanQuery",
                "Icm.Api.Models.ActivityQuery",
                "Icm.Api.Models.ActivityReadOptions",
                "Icm.Api.Models.BusPassAddress",
                "Icm.Api.Models.BusPassApplicantType",
                "Icm.Api.Models.BusPassApplication",
                "Icm.Api.Models.BusPassAttachment",
                "Icm.Api.Models.BusPassContactMethod",
                "Icm.Api.Models.BusPassPhoneType",
                "Icm.Api.Models.BusPassRequestType",
                "Icm.Api.Models.BusPassResult",
                "Icm.Api.Models.Case",
                "Icm.Api.Models.CaseAddress",
                "Icm.Api.Models.CaseContact",
                "Icm.Api.Models.CaseContactQuery",
                "Icm.Api.Models.Contact",
                "Icm.Api.Models.ContactNameMatch",
                "Icm.Api.Models.ContactPage",
                "Icm.Api.Models.ContactQuery",
                "Icm.Api.Models.OAuthClientCredentials",
                "Icm.Api.Models.Prospect",
                "Icm.Api.Models.ProspectInput",
                "Icm.Api.Models.ProspectPage",
                "Icm.Api.Models.ProspectQuery",
                "Icm.Api.Models.ProspectReadOptions",
                "Icm.Api.Models.ServiceRequest",
                "Icm.Api.Models.ServiceRequestContact",
                "Icm.Api.Models.ServiceRequestContactLink",
                "Icm.Api.Models.ServiceRequestInput",
                "Icm.Api.Models.ServiceRequestLink",
                "Icm.Api.Models.ServiceRequestPage",
                "Icm.Api.Models.ServiceRequestQuery",
                "Icm.Api.Models.ServiceRequestReadOptions",
                "Icm.Api.Repositories.ActivityRepository",
                "Icm.Api.Repositories.BusPassRepository",
                "Icm.Api.Repositories.CaseRepository",
                "Icm.Api.Repositories.ContactRepository",
                "Icm.Api.Repositories.IActivityRepository",
                "Icm.Api.Repositories.IBusPassRepository",
                "Icm.Api.Repositories.ICaseRepository",
                "Icm.Api.Repositories.IContactRepository",
                "Icm.Api.Repositories.IOAuthTokenRepository",
                "Icm.Api.Repositories.IProspectRepository",
                "Icm.Api.Repositories.IServiceRequestRepository",
                "Icm.Api.Repositories.IcmResponseException",
                "Icm.Api.Repositories.IcmWorkspaceHandler",
                "Icm.Api.Repositories.OAuthTokenException",
                "Icm.Api.Repositories.OAuthTokenRepository",
                "Icm.Api.Repositories.ProspectRepository",
                "Icm.Api.Repositories.ServiceRequestRepository",
                "Icm.Api.Services.ActivityService",
                "Icm.Api.Services.BusPassService",
                "Icm.Api.Services.CaseService",
                "Icm.Api.Services.ContactService",
                "Icm.Api.Services.IActivityService",
                "Icm.Api.Services.IBusPassService",
                "Icm.Api.Services.ICaseService",
                "Icm.Api.Services.IContactService",
                "Icm.Api.Services.IOAuthTokenService",
                "Icm.Api.Services.IProspectService",
                "Icm.Api.Services.IServiceRequestService",
                "Icm.Api.Services.OAuthTokenService",
                "Icm.Api.Services.ProspectService",
                "Icm.Api.Services.ServiceRequestService",
            ];

            Assert.Equal(expected, exported);
        }

        [Fact]
        public void NothingFromTheTransportLayerEscapes()
        {
            // The same rule stated as an invariant, so a new wire contract is caught even
            // if someone updates the list above without thinking about it.
            // ".Contracts." rather than the full namespace, so the workflow contracts
            // under Icm.Api.Workflows.Contracts are held to the same rule.
            string[] leaked = [.. Library.GetExportedTypes()
                .Select(type => type.FullName!)
                .Where(name => name.Contains(".Contracts.", StringComparison.Ordinal)
                    || name.Contains("Siebel", StringComparison.Ordinal)
                    || name.EndsWith("Api", StringComparison.Ordinal))];

            Assert.Empty(leaked);
        }

        [Fact]
        public void TheTestsThemselvesCanStillSeeTheInternals()
        {
            // If InternalsVisibleTo is ever dropped, this file stops compiling — but so
            // would half the suite, with a less obvious reason. Named here so the cause is
            // findable.
            Assert.NotNull(typeof(Icm.Api.Contracts.SiebelServiceRequest));
            Assert.NotNull(typeof(Icm.Api.IServiceRequestApi));
        }
    }
}
