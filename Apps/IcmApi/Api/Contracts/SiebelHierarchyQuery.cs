namespace Icm.Api.Contracts
{
    using Refit;

    /// <summary>
    /// The query string of a hierarchical list GET: one that returns a component's rows with
    /// their child components nested under them, as <c>QueryHierarchy</c> names them.
    /// </summary>
    /// <remarks>
    /// <para>
    /// The search lives inside <see cref="QueryHierarchy"/>, not in a <c>searchspec</c>
    /// parameter. There is no <c>StartRowNum</c> here on purpose: MEASURED on SIT1 on
    /// 2026-12-17, a hierarchical read ignores it, answering every page with the first rows
    /// again and dropping their grandchildren. A caller reads one page of
    /// <see cref="PageSize"/> rows and treats a <c>lastpage</c> of <c>false</c> as a failure.
    /// </para>
    /// </remarks>
    internal class SiebelHierarchyQuery
    {
        /// <summary>
        /// Gets or sets <c>uniformresponse</c>. <see cref="SiebelFlag.Yes"/> makes
        /// <c>items</c>, and every nested child, an array whatever the row count; without
        /// it a single row is an object (MEASURED 2026-12-17).
        /// </summary>
        [AliasAs("uniformresponse")]
        public string? UniformResponse { get; set; } = SiebelFlag.Yes;

        /// <summary>
        /// Gets or sets <c>QueryHierarchy</c>: a JSON object naming the top component with
        /// its <c>searchspec</c>, and the child components to nest, e.g.
        /// <c>{"HLS Case Contact":{"searchspec":"…","HLS Case":{"ICM Case Address":{}}}}</c>.
        /// </summary>
        [AliasAs("QueryHierarchy")]
        public string? QueryHierarchy { get; set; }

        /// <summary>Gets or sets <c>PageSize</c>, the top-level rows per page (1 to 100).</summary>
        [AliasAs("PageSize")]
        public int? PageSize { get; set; }

        /// <summary>Gets or sets <c>ViewMode</c>, the Siebel visibility mode.</summary>
        [AliasAs("ViewMode")]
        public string? ViewMode { get; set; }
    }
}
