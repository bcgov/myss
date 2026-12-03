namespace Myss.Api.Tests.Contracts
{
    using System.Text.RegularExpressions;

    /// <summary>
    /// Bus Pass V1 never depends on V2 (ADR-0011): no V1 bus pass source file, in
    /// any app, mentions V2's namespace, form id, routes or files. A V2 change that
    /// needs one is a change to V1, which the ticket rules out.
    /// </summary>
    public partial class BusPassV1IsolationTests
    {
        private static readonly string[] SourceRoots =
        [
            "Apps/MyssApi",
            "Apps/MyssApi.Tests",
            "Apps/MyssAdminApi",
            "Apps/MyssAdminApi.Tests",
            "Apps/MyssCommon",
            "Apps/MyssCommon.Tests",
            "Apps/MyssWebclient/src",
            "Apps/MyssWebCommon/src",
        ];

        // Shared entry points that choose between the versions, not V1 code.
        private static readonly HashSet<string> SharedEntryPoints = new(StringComparer.Ordinal)
        {
            "BusPassRoute.tsx",
            "BusPassRoute.browser.test.tsx",
            "BusPassCallout.tsx",
            "BusPassCallout.browser.test.tsx",
            "BusPassV1IsolationTests.cs",
        };

        [Fact]
        public void TheGuardFindsTheV1Files()
        {
            Assert.Contains(V1Files(), path => path.EndsWith("BusPassSubmissionService.cs", StringComparison.Ordinal));
            Assert.Contains(V1Files(), path => path.EndsWith("BusPassForm.tsx", StringComparison.Ordinal));
        }

        [Fact]
        public void NoV1BusPassFile_ReferencesV2()
        {
            string[] offenders =
            [
                .. V1Files()
                    .Where(path => V2Reference().IsMatch(File.ReadAllText(path)))
                    .Select(path => Path.GetRelativePath(RepositoryRoot(), path)),
            ];

            Assert.Empty(offenders);
        }

        private static IEnumerable<string> V1Files()
        {
            string root = RepositoryRoot();
            return SourceRoots
                .Select(relative => Path.Combine(root, relative))
                .Where(Directory.Exists)
                .SelectMany(directory => Directory.EnumerateFiles(directory, "*", SearchOption.AllDirectories))
                .Where(path => !IsBuildOutput(path))
                .Where(path => Path.GetExtension(path) is ".cs" or ".ts" or ".tsx" or ".css")
                .Where(path =>
                {
                    string name = Path.GetFileName(path);
                    return name.Contains("buspass", StringComparison.OrdinalIgnoreCase)
                        && !name.Contains("V2", StringComparison.Ordinal)
                        && !SharedEntryPoints.Contains(name);
                });
        }

        private static bool IsBuildOutput(string path) =>
            path.Split(Path.DirectorySeparatorChar).Any(part => part is "bin" or "obj" or "node_modules" or "generated");

        private static string RepositoryRoot()
        {
            for (DirectoryInfo? directory = new(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
            {
                if (File.Exists(Path.Combine(directory.FullName, "Apps", "MySS.sln")))
                {
                    return directory.FullName;
                }
            }

            throw new DirectoryNotFoundException("The repository root (Apps/MySS.sln) is not above the test assembly.");
        }

        [GeneratedRegex(@"BusPassV2|bus-pass-v2|bus-pass/v2|buspass/v2", RegexOptions.IgnoreCase)]
        private static partial Regex V2Reference();
    }
}
