namespace Myss.Api.Intake
{
    using System;
    using Myss.Common.Attachments;
    using System.Collections.Generic;
    using System.Linq;
    using System.Text.Json;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using Myss.Api.Models;
    using Myss.Api.Providers;
    using Myss.Api.Services;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;
    using Myss.FormSpec.Domain;
    using Myss.Common.Auth;
    using Myss.Common.Content;

    /// <summary>
    /// Applicant-side intake over the intake schema and the platform event
    /// store. The forms module is used through its spec provider and its
    /// validator only, never its tables; the profile check goes through the
    /// registration service the same way.
    /// </summary>
    public class IntakeService : IIntakeService
    {
        /// <summary>The only form this slice serves.</summary>
        public const string FormSpecId = IntakeFormSpecIds.IncomeAssistance;

        /// <summary>The ID the product team publishes for Application for Assistance.</summary>
        public const string AfaFormSpecId = IntakeFormSpecIds.ApplicationForAssistance;

        private readonly ILogger<IntakeService> _logger;
        private readonly IntakeDbContext _dbContext;
        private readonly IEventStore _eventStore;
        private readonly IFormSpecProvider _formSpecProvider;
        private readonly IUserProfileService _userProfileService;
        private readonly ICurrentUserAccessor _currentUserAccessor;
        private readonly TimeProvider _timeProvider;
        private readonly IErrorMessageProvider _errorMessageProvider;
        private readonly IAttachmentsService _attachmentsService;

        /// <summary>
        /// Initializes a new instance of the <see cref="IntakeService"/> class.
        /// </summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="dbContext">Injected intake db context.</param>
        /// <param name="eventStore">Injected event store.</param>
        /// <param name="formSpecProvider">Injected form spec provider.</param>
        /// <param name="userProfileService">Injected registration-profile service.</param>
        /// <param name="currentUserAccessor">Injected current user accessor.</param>
        /// <param name="timeProvider">Injected time provider.</param>
        /// <param name="errorMessageProvider">Injected error message catalogue provider.</param>
        /// <param name="attachmentsService">Injected attachments service (the documents a submit records).</param>
        public IntakeService(
            ILogger<IntakeService> logger,
            IntakeDbContext dbContext,
            IEventStore eventStore,
            IFormSpecProvider formSpecProvider,
            IUserProfileService userProfileService,
            ICurrentUserAccessor currentUserAccessor,
            TimeProvider timeProvider,
            IErrorMessageProvider errorMessageProvider,
            IAttachmentsService attachmentsService)
        {
            _attachmentsService = attachmentsService;
            _logger = logger;
            _dbContext = dbContext;
            _eventStore = eventStore;
            _formSpecProvider = formSpecProvider;
            _userProfileService = userProfileService;
            _currentUserAccessor = currentUserAccessor;
            _timeProvider = timeProvider;
            _errorMessageProvider = errorMessageProvider;
        }

        /// <inheritdoc/>
        public Task<IntakeResultModel> CreateAsync(CancellationToken cancellationToken)
        {
            return CreateForFormAsync(FormSpecId, cancellationToken);
        }

        /// <inheritdoc/>
        public Task<IntakeResultModel> CreateAfaAsync(CancellationToken cancellationToken)
        {
            return CreateForFormAsync(AfaFormSpecId, cancellationToken);
        }

        private async Task<IntakeResultModel> CreateForFormAsync(string formSpecId, CancellationToken cancellationToken)
        {
            string subject = RequireSubject();
            if (!await _userProfileService.HasProfileAsync(subject, cancellationToken))
            {
                return IntakeResultModel.ProfileRequired();
            }

            FormSpecModel? latest = await _formSpecProvider.GetLatestAsync(formSpecId, cancellationToken);
            if (latest is null)
            {
                _logger.LogWarning("No published spec for {FormSpecId}; cannot start an application", formSpecId);
                return formSpecId == AfaFormSpecId
                    ? IntakeResultModel.SpecNotPublished()
                    : IntakeResultModel.SpecUnavailable();
            }

            DateTimeOffset now = _timeProvider.GetUtcNow();
            var row = new ApplicationAnswers
            {
                Id = Guid.NewGuid(),
                OwnerSubject = subject,
                FormSpecId = formSpecId,
                Channel = RequestChannels.Client,
                FormSpecVersion = latest.Version,
                Answers = JsonDocument.Parse("{}"),
                Version = 1,
                CreatedAt = now,
                UpdatedAt = now,
            };
            _dbContext.Applications.Add(row);
            await _dbContext.SaveChangesAsync(cancellationToken);

            _logger.LogInformation(
                "Started application {ApplicationId} on {FormSpecId} v{FormSpecVersion}",
                row.Id,
                row.FormSpecId,
                row.FormSpecVersion);

            return IntakeResultModel.Ok(ToModel(row, ApplicationState.Seed, spec: null));
        }

        /// <inheritdoc/>
        public async Task<IReadOnlyList<ApplicationSummaryModel>> ListMineAsync(CancellationToken cancellationToken)
        {
            return await ListMineForFormAsync(FormSpecId, cancellationToken);
        }

        /// <inheritdoc/>
        public Task<IReadOnlyList<ApplicationSummaryModel>> ListMyAfaAsync(CancellationToken cancellationToken)
        {
            return ListMineForFormAsync(AfaFormSpecId, cancellationToken);
        }

        private async Task<IReadOnlyList<ApplicationSummaryModel>> ListMineForFormAsync(
            string? formSpecId,
            CancellationToken cancellationToken)
        {
            string subject = RequireSubject();
            List<ApplicationAnswers> rows = await _dbContext.Applications
                .AsNoTracking()
                .Where(a => a.OwnerSubject == subject && (formSpecId == null || a.FormSpecId == formSpecId))
                .OrderByDescending(a => a.CreatedAt)
                .ToListAsync(cancellationToken);

            IReadOnlyDictionary<Guid, EventStream> streams = await _eventStore.LoadManyAsync(
                rows.Select(r => r.Id).ToList(),
                cancellationToken);

            return rows
                .Select(row => ToSummary(row, ApplicationProjection.Fold(streams[row.Id])))
                .ToList();
        }

        /// <inheritdoc/>
        public async Task<IntakeResultModel> GetAsync(Guid id, CancellationToken cancellationToken)
        {
            return await GetForFormAsync(id, formSpecId: null, cancellationToken);
        }

        /// <inheritdoc/>
        public Task<IntakeResultModel> GetAfaAsync(Guid id, CancellationToken cancellationToken)
        {
            return GetForFormAsync(id, AfaFormSpecId, cancellationToken);
        }

        private async Task<IntakeResultModel> GetForFormAsync(
            Guid id,
            string? formSpecId,
            CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await FindOwnAsync(id, track: false, cancellationToken, formSpecId);
            if (row is null)
            {
                return IntakeResultModel.NotFound();
            }

            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            FormSpecModel? spec = await PinnedSpecAsync(row, cancellationToken);
            return IntakeResultModel.Ok(ToModel(row, state, spec));
        }

        /// <inheritdoc/>
        public async Task<IntakeResultModel> SaveAnswersAsync(
            Guid id,
            ApplicationAnswersRequestModel request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            ApplicationAnswers? row = await FindOwnAsync(id, track: true, cancellationToken);
            if (row is null)
            {
                return IntakeResultModel.NotFound();
            }

            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            if (!ApplicationProjection.CanSave(state))
            {
                return IntakeResultModel.NotEditable(row.Version);
            }

            if (row.Version != request.Version)
            {
                return IntakeResultModel.StaleVersion(row.Version);
            }

            FormSpecModel? spec = await PinnedSpecAsync(row, cancellationToken);
            if (spec is null)
            {
                return IntakeResultModel.SpecUnavailable();
            }

            // A draft is allowed to be incomplete, and half-typed: the required
            // and format checks are submit's. Unknown keys and wrong types are
            // still refused, so the working copy never holds what the form
            // could not have produced.
            JsonElement answers = await WithLinkedFilesAsync(id, spec, request.Answers, cancellationToken);
            IReadOnlyList<ValidationErrorModel> errors = FormSpecValidator
                .Validate(spec.Spec, answers)
                .Where(e => string.Equals(e.Keyword, ValidationKeywords.FieldUnknown, StringComparison.Ordinal)
                    || string.Equals(e.Keyword, ValidationKeywords.FieldWrongType, StringComparison.Ordinal))
                .ToList();
            if (errors.Count > 0)
            {
                return IntakeResultModel.Invalid(await this.WordAsync(errors, cancellationToken));
            }

            row.Answers = JsonDocument.Parse(answers.GetRawText());
            row.Version = request.Version + 1;
            row.UpdatedAt = _timeProvider.GetUtcNow();
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                // The row moved between the read above and this write: the
                // token in the WHERE clause matched nothing. Same answer as the
                // early check, the current version just is not known here.
                return IntakeResultModel.StaleVersion(currentVersion: null);
            }

            return IntakeResultModel.Ok(ToModel(row, state, spec: null));
        }

        /// <inheritdoc/>
        public async Task<IntakeResultModel> SubmitAsync(
            Guid id,
            ApplicationAnswersRequestModel request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            ApplicationAnswers? row = await FindOwnAsync(id, track: true, cancellationToken);
            if (row is null)
            {
                return IntakeResultModel.NotFound();
            }

            EventStream stream = await _eventStore.LoadAsync(id, cancellationToken);
            ApplicationState state = ApplicationProjection.Fold(stream);
            if (!ApplicationProjection.CanSubmit(state))
            {
                return IntakeResultModel.NotEditable(row.Version);
            }

            if (row.Version != request.Version)
            {
                return IntakeResultModel.StaleVersion(row.Version);
            }

            FormSpecModel? spec = await PinnedSpecAsync(row, cancellationToken);
            if (spec is null)
            {
                return IntakeResultModel.SpecUnavailable();
            }

            JsonElement answers = await WithLinkedFilesAsync(id, spec, request.Answers, cancellationToken);
            IReadOnlyList<ValidationErrorModel> errors = FormSpecValidator.Validate(spec.Spec, answers);
            if (errors.Count > 0)
            {
                // Count only; the values are the reason this failed and are the
                // last thing that should reach a log.
                _logger.LogInformation(
                    "Refused submit of application {ApplicationId}: {ErrorCount} validation error(s)",
                    id,
                    errors.Count);
                return IntakeResultModel.Invalid(await this.WordAsync(errors, cancellationToken));
            }

            // Three writes, in this order, so the answers change only once the
            // event has landed. First claim the row's version token, answers
            // untouched: any other tab still holding the old version is
            // refused from here on, including after a return reopens the
            // application, and so is a save or withdrawal that read the row
            // before this point. A withdrawal that landed after the status
            // check above has already claimed the token, so this matches
            // nothing and the submit stops with nothing changed.
            row.Version = request.Version + 1;
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                return IntakeResultModel.StaleVersion(currentVersion: null);
            }

            // Then the event. A returned application is resubmitted rather
            // than submitted again. A withdrawal that read the row after the
            // claim and appended first makes this fail, and the answers have
            // not been touched.
            // The supporting documents as they stand now: the worker sees
            // these and nothing uploaded after this point.
            IReadOnlyList<AttachmentResponseModel> documents =
                await _attachmentsService.ListForSubmissionAsync(id, cancellationToken);
            var payload = new SubmittedPayload
            {
                FormSpecVersion = row.FormSpecVersion,
                Answers = answers,
                AttachmentIds = documents.Select(d => d.Id).ToList(),
            };
            string eventType = ApplicationProjection.SubmitEventFor(state);
            try
            {
                await _eventStore.AppendAsync(
                    id,
                    stream.Version,
                    [payload.ToEvent(eventType)],
                    ApplicationActors.Applicant(row.OwnerSubject),
                    cancellationToken);
            }
            catch (ConcurrencyException ex)
            {
                _logger.LogInformation(ex, "Submit of application {ApplicationId} lost a race; the caller reloads", id);
                return IntakeResultModel.StreamConflict(row.Version);
            }

            // Last the working copy a return starts from, still under the
            // claimed token (the version stays where the claim put it). The
            // answers that count are the event's, so if a withdrawal claimed
            // the row since then this write matches nothing, the retained
            // answers stay as they were, and the submit still stands.
            row.Answers = JsonDocument.Parse(answers.GetRawText());
            row.UpdatedAt = _timeProvider.GetUtcNow();
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                _logger.LogInformation(
                    "Application {ApplicationId} was claimed after its submit landed; its working copy keeps the earlier answers",
                    id);
                await _dbContext.Entry(row).ReloadAsync(cancellationToken);
            }

            _logger.LogInformation(
                "{EventType} application {ApplicationId} on {FormSpecId} v{FormSpecVersion}",
                eventType,
                id,
                row.FormSpecId,
                row.FormSpecVersion);

            ApplicationState submitted = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            return IntakeResultModel.Ok(ToModel(row, submitted, spec: null));
        }

        /// <inheritdoc/>
        public async Task<IntakeResultModel> WithdrawAsync(Guid id, CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await FindOwnAsync(id, track: true, cancellationToken);
            if (row is null)
            {
                return IntakeResultModel.NotFound();
            }

            EventStream stream = await _eventStore.LoadAsync(id, cancellationToken);
            ApplicationState state = ApplicationProjection.Fold(stream);
            if (!ApplicationProjection.CanWithdraw(state))
            {
                _logger.LogInformation("Refused withdrawal of application {ApplicationId} in status {Status}", id, state.StatusCode);
                return IntakeResultModel.NotEditable(row.Version);
            }

            // Claim the row before the event, under the same version token a
            // save or submit writes it with. Whichever of them commits first
            // wins: a save or submit that passed its status check before this
            // point now matches nothing and is refused, a submit that claimed
            // first but has not appended yet loses at its append, and a
            // withdrawal that read the row before one of them landed is
            // refused here, so the retained answers are never changed after
            // the application is withdrawn. The answers and UpdatedAt are
            // left as they were.
            row.Version++;
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                _logger.LogInformation("Withdrawal of application {ApplicationId} lost a race with a save or submit; the caller reloads", id);
                return IntakeResultModel.StaleVersion(currentVersion: null);
            }

            try
            {
                await _eventStore.AppendAsync(
                    id,
                    stream.Version,
                    [new MarkerPayload().ToEvent(ApplicationEventTypes.Withdrawn)],
                    ApplicationActors.Applicant(row.OwnerSubject),
                    cancellationToken);
            }
            catch (ConcurrencyException ex)
            {
                _logger.LogInformation(ex, "Withdrawal of application {ApplicationId} lost a race; the caller reloads", id);
                return IntakeResultModel.StreamConflict(row.Version);
            }

            _logger.LogInformation("Withdrew application {ApplicationId}", id);
            ApplicationState withdrawn = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            return IntakeResultModel.Ok(ToModel(row, withdrawn, spec: null));
        }

        /// <summary>
        /// Swaps the validators' compiled default wording for the catalogue the
        /// content engine publishes, keyword by keyword. Read only on a refused
        /// path: an accepted save or submit never needs it.
        /// </summary>
        private async Task<IReadOnlyList<ValidationErrorModel>> WordAsync(
            IReadOnlyList<ValidationErrorModel> errors,
            CancellationToken cancellationToken)
        {
            return ErrorMessageResolver.Resolve(
                errors,
                await _errorMessageProvider.GetMessagesAsync(cancellationToken));
        }

        private string RequireSubject()
        {
            CurrentUser user = _currentUserAccessor.User;
            if (!user.IsAuthenticated || string.IsNullOrWhiteSpace(user.Subject))
            {
                throw new InvalidOperationException("An authenticated identity is required to work on an application.");
            }

            return user.Subject;
        }

        /// <inheritdoc/>
        public async Task<IntakeOutcome> CheckAttachmentAccessAsync(
            Guid id,
            bool change,
            CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await FindOwnAsync(id, track: false, cancellationToken);
            if (row is null)
            {
                return IntakeOutcome.NotFound;
            }

            if (!change)
            {
                return IntakeOutcome.Ok;
            }

            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            return ApplicationProjection.CanSave(state) ? IntakeOutcome.Ok : IntakeOutcome.NotEditable;
        }

        /// <inheritdoc/>
        public async Task<bool> HasDocumentQuestionAsync(Guid id, string questionKey, CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await FindOwnAsync(id, track: false, cancellationToken);
            FormSpecModel? spec = row is null ? null : await PinnedSpecAsync(row, cancellationToken);
            return spec is not null
                && DocumentUploads.Find(spec.Spec, row!.Answers.RootElement)
                    .Any(q => string.Equals(q.Key, questionKey, StringComparison.Ordinal));
        }

        /// <summary>
        /// The answers with each document upload question answered by the files
        /// linked to it, whatever the client sent, so a required document is
        /// one that was really uploaded.
        /// </summary>
        private async Task<JsonElement> WithLinkedFilesAsync(
            Guid id,
            FormSpecModel spec,
            JsonElement answers,
            CancellationToken cancellationToken)
        {
            IReadOnlyList<DocumentUploadQuestion> questions = DocumentUploads.Find(spec.Spec, answers);
            if (questions.Count == 0)
            {
                return answers;
            }

            IReadOnlyList<AttachmentResponseModel> documents =
                await _attachmentsService.ListForSubmissionAsync(id, cancellationToken);
            return DocumentUploads.WithFiles(
                answers,
                questions,
                documents.Where(d => d.QuestionKey is not null).ToLookup(d => d.QuestionKey!, d => d.Id));
        }

        /// <summary>
        /// The spec version the application is pinned to, as it applies to the
        /// channel the application was started in: the form both served and
        /// checked. Null when the content engine no longer has that version.
        /// </summary>
        private async Task<FormSpecModel?> PinnedSpecAsync(ApplicationAnswers row, CancellationToken cancellationToken)
        {
            FormSpecModel? spec = await _formSpecProvider.GetVersionAsync(row.FormSpecId, row.FormSpecVersion, cancellationToken);
            return spec is null ? null : ChannelSpec.Resolve(spec, row.Channel);
        }

        private Task<ApplicationAnswers?> FindOwnAsync(
            Guid id,
            bool track,
            CancellationToken cancellationToken,
            string? formSpecId = null)
        {
            // Owner is part of the lookup, not a check after it: a row that is
            // not the caller's does not exist, so ids cannot be enumerated.
            string subject = RequireSubject();
            IQueryable<ApplicationAnswers> query = _dbContext.Applications;
            if (!track)
            {
                query = query.AsNoTracking();
            }

            return query.SingleOrDefaultAsync(
                a => a.Id == id && a.OwnerSubject == subject && (formSpecId == null || a.FormSpecId == formSpecId),
                cancellationToken);
        }

        private static ApplicationSummaryModel ToSummary(ApplicationAnswers row, ApplicationState state)
        {
            return new ApplicationSummaryModel
            {
                Id = row.Id,
                ReferenceNumber = ApplicationReference.From(row.Id),
                Status = state.StatusCode,
                Version = row.Version,
                FormSpecId = row.FormSpecId,
                FormSpecVersion = row.FormSpecVersion,
                CreatedAt = row.CreatedAt,
                UpdatedAt = row.UpdatedAt,
                SubmittedAt = state.SubmittedAt,
            };
        }

        private static ApplicationModel ToModel(ApplicationAnswers row, ApplicationState state, FormSpecModel? spec)
        {
            return new ApplicationModel
            {
                Id = row.Id,
                ReferenceNumber = ApplicationReference.From(row.Id),
                Status = state.StatusCode,
                Version = row.Version,
                FormSpecId = row.FormSpecId,
                FormSpecVersion = row.FormSpecVersion,
                CreatedAt = row.CreatedAt,
                UpdatedAt = row.UpdatedAt,
                SubmittedAt = state.SubmittedAt,
                Channel = row.Channel,
                Answers = AnswersFor(row, state),
                Spec = spec,
            };
        }

        /// <summary>
        /// The answers the applicant sees. A draft shows its working copy and
        /// a submitted application what the log holds. A returned application
        /// is editable again and shows the last submitted answers until the
        /// applicant saves after the return. Submit now copies the answers
        /// into the row, so the two agree; the rule still matters for rows
        /// submitted before it did, which may hold an earlier draft.
        /// </summary>
        private static JsonElement AnswersFor(ApplicationAnswers row, ApplicationState state)
        {
            bool savedSinceReturn = state.Status == ApplicationStatus.Returned
                && state.ReturnedAt is not null
                && row.UpdatedAt > state.ReturnedAt;
            return state.Submitted is null || savedSinceReturn
                ? row.Answers.RootElement.Clone()
                : state.Submitted.Answers;
        }
    }
}
