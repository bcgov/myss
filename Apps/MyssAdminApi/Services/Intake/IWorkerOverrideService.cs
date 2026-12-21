namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;
    using System.Threading;
    using System.Threading.Tasks;

    /// <summary>
    /// Worker override (MYSS-321): a worker fills in the simplified Application
    /// for Assistance for a client who cannot submit their own. Drafts are open
    /// to every worker. The submit makes the client's worker override account
    /// and puts the application in the worker queue.
    /// </summary>
    public interface IWorkerOverrideService
    {
        /// <summary>
        /// Starts a draft on the latest published Application for Assistance,
        /// with the client's details (MYSS-392) checked and kept on the draft.
        /// </summary>
        /// <param name="client">
        /// The client's details; null only from a staff app older than
        /// MYSS-392, whose draft then takes them from the answers.
        /// </param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The draft, with the spec that renders it, or why not.</returns>
        Task<WorkerOverrideResultModel> CreateAsync(WorkerOverrideClientDetailsModel? client, CancellationToken cancellationToken);

        /// <summary>
        /// Lists the worker override applications not yet submitted (MYSS-322):
        /// every worker's drafts, most recently saved first.
        /// </summary>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The drafts.</returns>
        Task<IReadOnlyList<WorkerOverrideDraftSummaryModel>> ListDraftsAsync(CancellationToken cancellationToken);

        /// <summary>Reads a worker override application, with the spec that renders it.</summary>
        /// <param name="id">The application identifier.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The application, or NotFound.</returns>
        Task<WorkerOverrideResultModel> GetAsync(Guid id, CancellationToken cancellationToken);

        /// <summary>Saves a draft's answers, complete or not.</summary>
        /// <param name="id">The application identifier.</param>
        /// <param name="request">The row version last read and the answers.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The saved draft, or why not.</returns>
        Task<WorkerOverrideResultModel> SaveAnswersAsync(
            Guid id,
            WorkerOverrideAnswersRequestModel request,
            CancellationToken cancellationToken);

        /// <summary>
        /// Replaces the client's details (MYSS-392) on a draft, or on one
        /// returned for more information.
        /// </summary>
        /// <param name="id">The application identifier.</param>
        /// <param name="request">The row version last read and the details.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The saved draft, or why not.</returns>
        Task<WorkerOverrideResultModel> SaveClientAsync(
            Guid id,
            WorkerOverrideClientRequestModel request,
            CancellationToken cancellationToken);

        /// <summary>
        /// Submits: validates the answers, makes (or updates) the client's
        /// worker override account, and records the submit with the worker as
        /// its actor, which puts it in the worker queue.
        /// </summary>
        /// <param name="id">The application identifier.</param>
        /// <param name="request">The row version last read and the answers.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The submitted application, or why not.</returns>
        Task<WorkerOverrideResultModel> SubmitAsync(
            Guid id,
            WorkerOverrideAnswersRequestModel request,
            CancellationToken cancellationToken);
    }
}
