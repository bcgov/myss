namespace Myss.Common.BusPassV2
{
    /// <summary>
    /// The Bus Pass V2 form. Its spec is a separate line of versions from V1's
    /// <c>bc-bus-pass</c>; Strapi seeds v1 as a copy of V1 v9 (ADR-0012).
    /// </summary>
    public static class BusPassV2Form
    {
        /// <summary>The form spec id in the content engine.</summary>
        public const string FormSpecId = "bc-bus-pass-v2";
    }
}
