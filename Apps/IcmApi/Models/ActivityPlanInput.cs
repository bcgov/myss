namespace Icm.Api.Models
{
    /// <summary>An activity plan to apply to a service request: the template to run, and the plan's starting status.</summary>
    /// <remarks>
    /// <para>
    /// Created as a <b>PUT</b> on the service request's <c>ActivityPlan</c> child, keyed by
    /// the placeholder <c>Id</c> <c>NULL</c>. ICM then creates the plan's first step itself,
    /// linked to the plan, just as the bus pass workflow's plans get theirs. MEASURED SIT1
    /// 2026-12-17: <c>Bus Pass - New Intake</c> on the directly created SR
    /// <c>1-5BASZTX</c> gave plan <c>1-5BAY13H</c> and step 01 "Validate Address and Promote
    /// Prospect". MEASURED 2026-12-16 on SIT2 and SIT1: <c>EA Portal Access</c>. The
    /// standalone <c>ActivityPlan/ActivityPlan</c> path refuses the same body
    /// (<c>SBL-EAI-04401</c>, the <c>Template</c> picklist is bounded by the parent SR), so
    /// a plan is only ever created on its service request.
    /// </para>
    /// <para>
    /// ICM runs the template's system steps inside the request, so the call returns only
    /// when they are done: 4.5 s for <c>Bus Pass - New Intake</c> (one staff step), but
    /// 25–41 s for <c>EA Portal Access</c> (system steps that create a contact). Give the
    /// HTTP client a timeout that allows for the template's steps.
    /// </para>
    /// <para>
    /// The templates the bus pass workflow applies, by SR sub type: Application →
    /// <c>Bus Pass - New Intake</c>; Change of Circumstance → <c>Bus Pass – Address Change</c>
    /// (with an en dash; not yet created through this call). Replacement, AANDC Online
    /// Request and Error - Web get no plan.
    /// </para>
    /// </remarks>
    public class ActivityPlanInput
    {
        /// <summary>Gets or sets the row id of the service request to apply the plan to. Required.</summary>
        public string? ServiceRequestId { get; set; }

        /// <summary>Gets or sets <c>Template</c>, the plan template's name, e.g. <c>Bus Pass - New Intake</c>. Required.</summary>
        public string? Template { get; set; }

        /// <summary>
        /// Gets or sets <c>Status</c>; null sends <c>In Progress</c>, which is what the
        /// plans the workflow applies read. ICM stores whatever is sent.
        /// </summary>
        public string? Status { get; set; }

        /// <summary>Gets or sets <c>Comments</c> (max 1500).</summary>
        public string? Comments { get; set; }
    }
}
