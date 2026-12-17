namespace Myss.Api.Intake
{
    using System;
    using System.Collections.Generic;
    using System.Threading;
    using System.Threading.Tasks;

    /// <summary>
    /// The applicant side of Application Intake: drafts, submits and reads of
    /// the caller's own applications. Every operation is scoped to the
    /// current user; an application another user owns does not exist as far
    /// as this service is concerned.
    /// </summary>
    public interface IIntakeService
    {
        /// <summary>
        /// Creates a new draft pinned to the latest published spec version.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, ProfileRequired or SpecUnavailable.</returns>
        Task<IntakeResultModel> CreateAsync(CancellationToken cancellationToken);

        /// <summary>Creates an AFA draft from the latest published product-authored form.</summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, ProfileRequired or SpecUnavailable.</returns>
        Task<IntakeResultModel> CreateAfaAsync(CancellationToken cancellationToken);

        /// <summary>
        /// Lists the caller's applications, newest first.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The summaries.</returns>
        Task<IReadOnlyList<ApplicationSummaryModel>> ListMineAsync(CancellationToken cancellationToken);

        /// <summary>Lists only the caller's AFA service requests.</summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The AFA summaries.</returns>
        Task<IReadOnlyList<ApplicationSummaryModel>> ListMyAfaAsync(CancellationToken cancellationToken);

        /// <summary>
        /// Reads one of the caller's applications with the archived spec.
        /// </summary>
        /// <param name="id">The application.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok or NotFound.</returns>
        Task<IntakeResultModel> GetAsync(Guid id, CancellationToken cancellationToken);

        /// <summary>Reads only an AFA request owned by the caller.</summary>
        /// <param name="id">The AFA request.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok or NotFound.</returns>
        Task<IntakeResultModel> GetAfaAsync(Guid id, CancellationToken cancellationToken);

        /// <summary>Withdraws the caller's draft, submitted or returned application.</summary>
        /// <param name="id">The application.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, NotFound, NotEditable or StreamConflict.</returns>
        Task<IntakeResultModel> WithdrawAsync(Guid id, CancellationToken cancellationToken);

        /// <summary>
        /// Saves the working copy of a draft, or of an application returned
        /// for more information.
        /// </summary>
        /// <param name="id">The application.</param>
        /// <param name="request">The row version last seen and the answers.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, NotFound, NotEditable, StaleVersion, Invalid or SpecUnavailable.</returns>
        Task<IntakeResultModel> SaveAnswersAsync(
            Guid id,
            ApplicationAnswersRequestModel request,
            CancellationToken cancellationToken);

        /// <summary>
        /// Submits a draft, or resubmits a returned application: full
        /// validation, then one Submitted or Resubmitted event.
        /// </summary>
        /// <param name="id">The application.</param>
        /// <param name="request">The row version last seen and the answers.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, NotFound, NotEditable, StaleVersion, StreamConflict, Invalid or SpecUnavailable.</returns>
        Task<IntakeResultModel> SubmitAsync(
            Guid id,
            ApplicationAnswersRequestModel request,
            CancellationToken cancellationToken);

        /// <summary>
        /// Checks the caller may see the supporting documents of an
        /// application, or change them. Reading needs only ownership;
        /// changing (adding or removing a file) also needs the application
        /// to be editable: a draft, or returned for more information.
        /// </summary>
        /// <param name="id">The application.</param>
        /// <param name="change">True to add or remove a file.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, NotFound or NotEditable.</returns>
        Task<IntakeOutcome> CheckAttachmentAccessAsync(Guid id, bool change, CancellationToken cancellationToken);

        /// <summary>
        /// Whether the form of one of the caller's applications has a document
        /// upload question with the given key.
        /// </summary>
        /// <param name="id">The application.</param>
        /// <param name="questionKey">The question's key.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>False also when the application or its form cannot be found.</returns>
        Task<bool> HasDocumentQuestionAsync(Guid id, string questionKey, CancellationToken cancellationToken);
    }
}
