namespace Icm.Api.Repositories
{
    using System;
    using System.Net.Http;
    using System.Threading;
    using System.Threading.Tasks;

    /// <summary>
    /// Sends every ICM request to a Siebel workspace by adding <c>workspace</c> (and,
    /// when given, <c>version</c>) to its query string.
    /// </summary>
    /// <remarks>
    /// <para>
    /// A workspace is a Siebel configuration branch: integration-object changes are made
    /// in one on ICM's development environment before they are promoted. MEASURED on
    /// icmdev 2026-12-02: <c>?workspace=dev_uutkarsh_myss_api_poc</c> adds the
    /// <c>GUID</c> field to <c>ICMContact</c> (and <c>Service Provider Sub Type</c> to
    /// <c>Cases/Case</c>), searches and single-record reads honour it, <c>version</c> is
    /// optional, and a workspace name ICM does not know is a <c>500</c>
    /// (<c>SBL-DAT-60313</c>, "Workspace config does not exist"). Writes and the bus pass
    /// workflow under a workspace have not been measured.
    /// </para>
    /// <para>
    /// A handler rather than a property on every query type, because the parameter belongs
    /// on every call to the environment — searches, reads, writes, describes — and a
    /// per-query property would be one more thing for each new call to forget. Add it to
    /// the ICM <see cref="HttpClient"/> only, never the token client, and only where the
    /// environment has the workspace: it is a per-environment setting, not a default.
    /// </para>
    /// <para>
    /// A request that already names a workspace is left alone, so a hand-built URL (the
    /// console's raw mode) can still target a different one.
    /// </para>
    /// </remarks>
    public sealed class IcmWorkspaceHandler : DelegatingHandler
    {
        private readonly string _parameters;

        /// <summary>
        /// Initializes a new instance of the <see cref="IcmWorkspaceHandler"/> class.
        /// </summary>
        /// <param name="workspace">The workspace name, e.g. <c>dev_uutkarsh_myss_api_poc</c>.</param>
        /// <param name="version">The workspace version, or null to let ICM choose.</param>
        /// <exception cref="ArgumentException">
        /// <paramref name="workspace"/> is blank, or either value carries a character
        /// outside letters, digits, <c>_</c>, <c>-</c> and <c>.</c>.
        /// </exception>
        public IcmWorkspaceHandler(string workspace, string? version = null)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(workspace);

            Workspace = Check(workspace, nameof(workspace));
            Version = string.IsNullOrWhiteSpace(version) ? null : Check(version, nameof(version));
            _parameters = Version is null
                ? $"workspace={Workspace}"
                : $"workspace={Workspace}&version={Version}";
        }

        /// <summary>Gets the workspace every request is sent to.</summary>
        public string Workspace { get; }

        /// <summary>Gets the workspace version, or null when ICM chooses.</summary>
        public string? Version { get; }

        /// <inheritdoc/>
        protected override Task<HttpResponseMessage> SendAsync(
            HttpRequestMessage request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);

            if (request.RequestUri is { IsAbsoluteUri: true } uri && !NamesWorkspace(uri.Query))
            {
                UriBuilder builder = new(uri)
                {
                    Query = uri.Query.Length > 1 ? $"{uri.Query[1..]}&{_parameters}" : _parameters,
                };
                request.RequestUri = builder.Uri;
            }

            return base.SendAsync(request, cancellationToken);
        }

        // Names are Siebel identifiers. Refusing anything else keeps the value from
        // needing escaping, and from smuggling a second parameter into every request.
        private static string Check(string value, string parameter)
        {
            foreach (char c in value)
            {
                if (!char.IsAsciiLetterOrDigit(c) && c is not ('_' or '-' or '.'))
                {
                    throw new ArgumentException(
                        $"The ICM {parameter} may contain only letters, digits, '_', '-' and '.'.",
                        parameter);
                }
            }

            return value;
        }

        private static bool NamesWorkspace(string query)
        {
            foreach (string pair in query.TrimStart('?').Split('&', StringSplitOptions.RemoveEmptyEntries))
            {
                if (pair.Split('=', 2)[0].Equals("workspace", StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }

            return false;
        }
    }
}
