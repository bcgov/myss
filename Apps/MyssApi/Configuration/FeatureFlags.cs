namespace Myss.Api.Configuration
{
    using System.Collections.Generic;

    /// <summary>
    /// The citizen features that can be switched on or off per environment
    /// (handbook §2.7: work that is merged but not ready stays behind a flag).
    /// Values come from the <c>FeatureManagement</c> section. A flag that is
    /// not set is off, so each environment turns on what it should show, e.g.
    /// <c>Myss_FeatureManagement__BusPass=true</c>. Endpoints are gated with
    /// <c>[FeatureGate]</c> and never run when off (usually a 404);
    /// the webclient reads the same values from <c>GET /v1/features</c> to
    /// hide the matching pages and links. Sign-in, registration and the
    /// dashboard are not flagged: every signed-in page depends on them.
    /// </summary>
    public static class FeatureFlags
    {
        /// <summary>The configuration section the flags are read from.</summary>
        public const string SectionName = "FeatureManagement";

        /// <summary>
        /// The public home page (MYSS-329). When off, the webclient sends anyone who
        /// lands on <c>/</c> to legacy MySelfServe (its <c>LEGACY_MYSS_URL</c> setting).
        /// </summary>
        public const string HomePage = "HomePage";

        /// <summary>Resetting a forgotten PIN by emailed link.</summary>
        public const string PinReset = "PinReset";

        /// <summary>
        /// Changing the email address on Account Info and proving it, and the
        /// registration address, by emailed link (MYSS-305).
        /// </summary>
        public const string EmailVerification = "EmailVerification";

        /// <summary>The public Pre-Eligibility Estimator.</summary>
        public const string EligibilityEstimator = "EligibilityEstimator";

        /// <summary>The public BC Bus Pass request.</summary>
        public const string BusPass = "BusPass";

        /// <summary>
        /// Bus Pass V2 (ADR-0012): its submit endpoint, its spec read anonymously
        /// and the webclient's <c>/buspass/v2</c>. Off, all three answer as if
        /// V2 did not exist.
        /// </summary>
        public const string BusPassV2 = "BusPassV2";

        /// <summary>
        /// The webclient's <c>/buspass</c> serves V2 instead of V1. Read only by
        /// the browser; each version's endpoint is gated by its own flag.
        /// </summary>
        public const string BusPassV2Default = "BusPassV2Default";

        /// <summary>The dashboard's Notifications section.</summary>
        public const string Notifications = "Notifications";

        /// <summary>The dashboard's Messages section.</summary>
        public const string Messages = "Messages";

        /// <summary>Service requests, AFA included.</summary>
        public const string ServiceRequests = "ServiceRequests";

        /// <summary>Account Info: phones, PIN and notification preferences.</summary>
        public const string AccountInfo = "AccountInfo";

        /// <summary>The Income Assistance application (intake).</summary>
        public const string Intake = "Intake";

        /// <summary>Virus-scanned file uploads.</summary>
        public const string Attachments = "Attachments";

        /// <summary>The tech demo pages and the demo endpoint.</summary>
        public const string TechDemos = "TechDemos";

        /// <summary>Every flag, in the order <c>GET /v1/features</c> lists them.</summary>
        public static readonly IReadOnlyList<string> All =
        [
            HomePage,
            PinReset,
            EmailVerification,
            EligibilityEstimator,
            BusPass,
            BusPassV2,
            BusPassV2Default,
            Notifications,
            Messages,
            ServiceRequests,
            AccountInfo,
            Intake,
            Attachments,
            TechDemos,
        ];
    }
}
