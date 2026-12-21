namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;
    using System.Globalization;
    using System.Linq;
    using System.Text.Json;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using Myss.AdminApi.Services;
    using Myss.Common.Auth;
    using Myss.Common.Content;
    using Myss.Data;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;
    using Myss.FormSpec.Domain;

    /// <summary>
    /// Worker override applications (MYSS-321) over the intake schema and the
    /// platform event store, on the citizen side's pattern (MyssApi's
    /// <c>IntakeService</c>): a working copy under a row version, and a
    /// <c>Submitted</c> event that carries the answers. The differences: the
    /// owner is the client's worker override subject, given to the draft when
    /// it starts so the submit has nothing to move; any worker may open any
    /// draft; and the submit's actor is the worker.
    /// A new draft starts on the citizen's own Application for Assistance
    /// (MYSS-345), resolved for the worker override channel; drafts started
    /// before that stay pinned to <see cref="IntakeFormSpecIds.WorkerOverrideAfa"/>.
    /// Since MYSS-392 the worker enters the client's details before the form,
    /// as a citizen gives theirs at registration, so the form can be the same
    /// for both: they are kept on the row (<see cref="ApplicationAnswers.ClientDetails"/>)
    /// and the submit makes the account from them. A row without them, started
    /// earlier, takes them from its answers as before.
    /// </summary>
    public class WorkerOverrideService : IWorkerOverrideService
    {
        private const string FormSpecId = IntakeFormSpecIds.ApplicationForAssistance;

        private static readonly JsonSerializerOptions DetailsJson = new(JsonSerializerDefaults.Web);

        private readonly ILogger<WorkerOverrideService> _logger;
        private readonly IntakeDbContext _dbContext;
        private readonly IEventStore _eventStore;
        private readonly IFormSpecProvider _formSpecProvider;
        private readonly ICurrentUserAccessor _currentUserAccessor;
        private readonly IWorkerOverrideAccountService _accounts;
        private readonly TimeProvider _timeProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="WorkerOverrideService"/> class.
        /// </summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="dbContext">Injected intake db context.</param>
        /// <param name="eventStore">Injected event store.</param>
        /// <param name="formSpecProvider">Injected form spec provider.</param>
        /// <param name="currentUserAccessor">Injected current user accessor.</param>
        /// <param name="accounts">Injected worker override account service.</param>
        /// <param name="timeProvider">Injected time provider.</param>
        public WorkerOverrideService(
            ILogger<WorkerOverrideService> logger,
            IntakeDbContext dbContext,
            IEventStore eventStore,
            IFormSpecProvider formSpecProvider,
            ICurrentUserAccessor currentUserAccessor,
            IWorkerOverrideAccountService accounts,
            TimeProvider timeProvider)
        {
            _logger = logger;
            _dbContext = dbContext;
            _eventStore = eventStore;
            _formSpecProvider = formSpecProvider;
            _currentUserAccessor = currentUserAccessor;
            _accounts = accounts;
            _timeProvider = timeProvider;
        }

        /// <inheritdoc/>
        public async Task<WorkerOverrideResultModel> CreateAsync(
            WorkerOverrideClientDetailsModel? client,
            CancellationToken cancellationToken)
        {
            string idir = RequireIdir();
            FormSpecModel? latest = await _formSpecProvider.GetLatestAsync(FormSpecId, cancellationToken);
            if (latest is null)
            {
                _logger.LogWarning("No published spec for {FormSpecId}; cannot start a worker override", FormSpecId);
                return WorkerOverrideResultModel.SpecNotPublished();
            }

            JsonDocument? details = null;
            if (client is not null)
            {
                List<ValidationErrorModel> errors = [];
                WorkerOverrideClient? checkedClient = ReadClient(client, errors);
                if (checkedClient is null)
                {
                    // Count only; the values are the client's.
                    _logger.LogInformation(
                        "Refused worker override start: {ErrorCount} client detail error(s)",
                        errors.Count);
                    return WorkerOverrideResultModel.Invalid(errors);
                }

                details = ToDocument(checkedClient);
            }

            DateTimeOffset now = _timeProvider.GetUtcNow();
            var row = new ApplicationAnswers
            {
                Id = Guid.NewGuid(),
                OwnerSubject = ProfileOrigins.WorkerOverrideSubject(Guid.NewGuid()),
                FormSpecId = FormSpecId,
                Channel = RequestChannels.WorkerOverride,
                StartedBy = idir,
                FormSpecVersion = latest.Version,
                Answers = JsonDocument.Parse("{}"),
                ClientDetails = details,
                Version = 1,
                CreatedAt = now,
                UpdatedAt = now,
            };
            _dbContext.Applications.Add(row);
            await _dbContext.SaveChangesAsync(cancellationToken);

            _logger.LogInformation(
                "Worker {Idir} started worker override application {ApplicationId} on v{FormSpecVersion}",
                idir,
                row.Id,
                row.FormSpecVersion);

            return WorkerOverrideResultModel.Ok(ToModel(row, ApplicationState.Seed, ChannelSpec.Resolve(latest, row.Channel), accountId: null));
        }

        /// <inheritdoc/>
        public async Task<IReadOnlyList<WorkerOverrideDraftSummaryModel>> ListDraftsAsync(CancellationToken cancellationToken)
        {
            RequireIdir();

            // Every worker override row, then the fold keeps those never
            // submitted, as the review queue does the other way round. A
            // returned application is not here: it was submitted, and it waits
            // in the review queue.
            List<ApplicationAnswers> rows = await _dbContext.Applications
                .AsNoTracking()
                .Where(a => a.Channel == RequestChannels.WorkerOverride)
                .ToListAsync(cancellationToken);
            IReadOnlyDictionary<Guid, EventStream> streams = await _eventStore.LoadManyAsync(
                rows.Select(r => r.Id).ToList(),
                cancellationToken);

            return rows
                .Where(row => ApplicationProjection.Fold(streams[row.Id]).Status == ApplicationStatus.Draft)
                .OrderByDescending(row => row.UpdatedAt)
                .Select(row => new WorkerOverrideDraftSummaryModel
                {
                    Id = row.Id,
                    ReferenceNumber = ApplicationReference.From(row.Id),
                    ClientName = ClientName(row),
                    StartedBy = row.StartedBy,
                    CreatedAt = row.CreatedAt,
                    UpdatedAt = row.UpdatedAt,
                })
                .ToList();
        }

        /// <inheritdoc/>
        public async Task<WorkerOverrideResultModel> GetAsync(Guid id, CancellationToken cancellationToken)
        {
            RequireIdir();
            ApplicationAnswers? row = await FindAsync(id, track: false, cancellationToken);
            if (row is null)
            {
                return WorkerOverrideResultModel.NotFound();
            }

            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            FormSpecModel? spec = await PinnedSpecAsync(row, cancellationToken);
            Guid? profileId = await _accounts.FindAsync(row.OwnerSubject, cancellationToken);
            return WorkerOverrideResultModel.Ok(ToModel(row, state, spec, profileId));
        }

        /// <inheritdoc/>
        public Task<WorkerOverrideResultModel> SaveAnswersAsync(
            Guid id,
            WorkerOverrideAnswersRequestModel request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            return SaveDraftAsync(
                id,
                request.Version,
                async row =>
                {
                    FormSpecModel? spec = await PinnedSpecAsync(row, cancellationToken);
                    if (spec is null)
                    {
                        return WorkerOverrideResultModel.SpecUnavailable();
                    }

                    // A draft may be incomplete and half-typed, as the citizen's may:
                    // the required and format checks are submit's. Unknown keys and
                    // wrong types are still refused.
                    JsonElement answers = WithoutFiles(spec, request.Answers, out _);
                    IReadOnlyList<ValidationErrorModel> errors = FormSpecValidator
                        .Validate(spec.Spec, answers)
                        .Where(e => string.Equals(e.Keyword, ValidationKeywords.FieldUnknown, StringComparison.Ordinal)
                            || string.Equals(e.Keyword, ValidationKeywords.FieldWrongType, StringComparison.Ordinal))
                        .ToList();
                    if (errors.Count > 0)
                    {
                        return WorkerOverrideResultModel.Invalid(errors);
                    }

                    row.Answers = JsonDocument.Parse(answers.GetRawText());
                    return null;
                },
                cancellationToken);
        }

        /// <inheritdoc/>
        public Task<WorkerOverrideResultModel> SaveClientAsync(
            Guid id,
            WorkerOverrideClientRequestModel request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            return SaveDraftAsync(
                id,
                request.Version,
                row =>
                {
                    // Unlike answers, the details are checked in full on every save:
                    // only a complete, valid set is kept, so the submit can rely on it.
                    List<ValidationErrorModel> errors = [];
                    WorkerOverrideClient? client = ReadClient(request.Client ?? new WorkerOverrideClientDetailsModel(), errors);
                    if (client is null)
                    {
                        _logger.LogInformation(
                            "Refused client details of worker override application {ApplicationId}: {ErrorCount} error(s)",
                            id,
                            errors.Count);
                        return Task.FromResult<WorkerOverrideResultModel?>(WorkerOverrideResultModel.Invalid(errors));
                    }

                    row.ClientDetails = ToDocument(client);
                    return Task.FromResult<WorkerOverrideResultModel?>(null);
                },
                cancellationToken);
        }

        /// <inheritdoc/>
        public async Task<WorkerOverrideResultModel> SubmitAsync(
            Guid id,
            WorkerOverrideAnswersRequestModel request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            string idir = RequireIdir();
            ApplicationAnswers? row = await FindAsync(id, track: true, cancellationToken);
            if (row is null)
            {
                return WorkerOverrideResultModel.NotFound();
            }

            EventStream stream = await _eventStore.LoadAsync(id, cancellationToken);
            ApplicationState state = ApplicationProjection.Fold(stream);
            if (!ApplicationProjection.CanSubmit(state))
            {
                return WorkerOverrideResultModel.NotEditable(row.Version);
            }

            if (row.Version != request.Version)
            {
                return WorkerOverrideResultModel.StaleVersion(row.Version);
            }

            FormSpecModel? spec = await PinnedSpecAsync(row, cancellationToken);
            if (spec is null)
            {
                return WorkerOverrideResultModel.SpecUnavailable();
            }

            // A worker has no upload for the form's document questions, so none
            // is required here; the review screen lists them as not submitted.
            JsonElement answers = WithoutFiles(spec, request.Answers, out IReadOnlyList<DocumentUploadQuestion> documentQuestions);
            List<ValidationErrorModel> errors =
                [.. DocumentUploads.WithoutMissingFiles(FormSpecValidator.Validate(spec.Spec, answers), documentQuestions)];
            WorkerOverrideClient? client = errors.Count == 0 ? ClientFor(row, answers, errors) : null;
            if (client is null)
            {
                // Count only; the values are the client's.
                _logger.LogInformation(
                    "Refused submit of worker override application {ApplicationId}: {ErrorCount} validation error(s)",
                    id,
                    errors.Count);
                return WorkerOverrideResultModel.Invalid(errors);
            }

            // The row first, as on the citizen side: it takes the answers and a
            // new version, so of two workers submitting one draft only one gets
            // past here.
            row.Answers = JsonDocument.Parse(answers.GetRawText());
            row.Version = request.Version + 1;
            row.UpdatedAt = _timeProvider.GetUtcNow();
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                return WorkerOverrideResultModel.StaleVersion(currentVersion: null);
            }

            // Then the account, before the event: a file in the queue always
            // has its account. Should the event then fail, the account is there
            // with these details and the next submit brings it up to date.
            Guid profileId = await _accounts.SaveAsync(row.OwnerSubject, client, idir, cancellationToken);

            var payload = new SubmittedPayload
            {
                FormSpecVersion = row.FormSpecVersion,
                Answers = answers,
            };
            string eventType = ApplicationProjection.SubmitEventFor(state);
            try
            {
                await _eventStore.AppendAsync(
                    id,
                    stream.Version,
                    [payload.ToEvent(eventType)],
                    ApplicationActors.Worker(idir),
                    cancellationToken);
            }
            catch (ConcurrencyException ex)
            {
                _logger.LogInformation(ex, "Submit of worker override application {ApplicationId} lost a race; the caller reloads", id);
                return WorkerOverrideResultModel.StaleVersion(row.Version);
            }

            _logger.LogInformation(
                "Worker {Idir} {EventType} worker override application {ApplicationId} for profile {ProfileId}",
                idir,
                eventType,
                id,
                profileId);

            ApplicationState submitted = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            return WorkerOverrideResultModel.Ok(ToModel(row, submitted, spec: null, profileId));
        }

        /// <summary>The answers without any the caller sent for the form's document upload questions.</summary>
        private static JsonElement WithoutFiles(
            FormSpecModel spec,
            JsonElement answers,
            out IReadOnlyList<DocumentUploadQuestion> questions)
        {
            questions = DocumentUploads.Find(spec.Spec, answers);
            return DocumentUploads.WithFiles(answers, questions, Array.Empty<Guid>().ToLookup(_ => string.Empty));
        }

        /// <summary>
        /// The client's details the account is made from: those kept on the
        /// row when the worker entered them before the form (MYSS-392),
        /// otherwise, for a row started earlier, those in its answers.
        /// </summary>
        private static WorkerOverrideClient? ClientFor(ApplicationAnswers row, JsonElement answers, List<ValidationErrorModel> errors)
        {
            WorkerOverrideClientDetailsModel? stored = StoredDetails(row);
            return stored is null ? ReadClient(answers, errors) : ReadClient(stored, errors);
        }

        /// <summary>
        /// The client's details from answers the form has already accepted, for
        /// a row started before MYSS-392. The form is authored in Strapi, so a
        /// field this needs may be missing from it, or not carry its rule: each
        /// is checked again here, and a gap is a field error rather than an
        /// account with a hole in it. The SIN may be left out; where the form
        /// requires it, the form has already refused its absence.
        /// </summary>
        private static WorkerOverrideClient? ReadClient(JsonElement answers, List<ValidationErrorModel> errors) =>
            CheckClient(
                Text(answers, "firstName"),
                Text(answers, "lastName"),
                Text(answers, "email"),
                Text(answers, "phone"),
                Text(answers, "dateOfBirth"),
                sinGiven: !Unanswered(answers, "sin"),
                Text(answers, "sin"),
                errors);

        /// <summary>The client's details as the worker entered them (MYSS-392); the SIN may be left out.</summary>
        private static WorkerOverrideClient? ReadClient(WorkerOverrideClientDetailsModel details, List<ValidationErrorModel> errors) =>
            CheckClient(
                Given(details.FirstName),
                Given(details.LastName),
                Given(details.Email),
                Given(details.Phone),
                Given(details.DateOfBirth),
                sinGiven: Given(details.Sin) is not null,
                Given(details.Sin),
                errors);

        /// <summary>
        /// Checks the client's details, each under its own field so the error
        /// lands on it: names and email, phone and date of birth required, and
        /// a SIN, when one is given, that is a valid SIN.
        /// </summary>
        private static WorkerOverrideClient? CheckClient(
            string? firstName,
            string? lastName,
            string? email,
            string? phone,
            string? dateOfBirth,
            bool sinGiven,
            string? sinText,
            List<ValidationErrorModel> errors)
        {
            Require(firstName, "firstName", errors);
            Require(lastName, "lastName", errors);

            DomainValidationResult<EmailAddress> validEmail = EmailAddress.TryCreate(email);
            Check(validEmail.IsValid, "email", validEmail.Keyword, validEmail.Message, errors);

            DomainValidationResult<PhoneNumber> validPhone = PhoneNumber.TryCreate(phone);
            Check(validPhone.IsValid, "phone", validPhone.Keyword, validPhone.Message, errors);

            string? sin = null;
            if (sinGiven)
            {
                DomainValidationResult<Sin> validSin = Sin.TryCreate(sinText);
                Check(validSin.IsValid, "sin", validSin.Keyword, validSin.Message, errors);
                sin = validSin.Value?.Digits;
            }

            if (!IsoDate.TryParse(dateOfBirth, out DateOnly birthDate))
            {
                errors.Add(Error("dateOfBirth", ValidationKeywords.DateInvalid, "Enter a valid date."));
            }
            else if (birthDate > DateOnly.FromDateTime(DateTime.UtcNow))
            {
                errors.Add(Error(
                    "dateOfBirth",
                    ValidationKeywords.RegistrationDateOfBirthInFuture,
                    "Date of birth cannot be in the future."));
            }

            if (errors.Count > 0)
            {
                return null;
            }

            return new WorkerOverrideClient(
                firstName!.Trim(),
                lastName!.Trim(),
                birthDate,
                validEmail.Value!.Value,
                validPhone.Value!.Digits,
                sin);
        }

        /// <summary>The checked details as the row keeps them, and as the API returns them.</summary>
        private static WorkerOverrideClientDetailsModel ToDetails(WorkerOverrideClient client) => new()
        {
            FirstName = client.FirstName,
            LastName = client.LastName,
            Email = client.Email,
            Phone = client.Phone,
            DateOfBirth = client.DateOfBirth.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            Sin = client.Sin,
        };

        private static JsonDocument ToDocument(WorkerOverrideClient client) =>
            JsonSerializer.SerializeToDocument(ToDetails(client), DetailsJson);

        /// <summary>The details kept on the row, or null for a row started before MYSS-392.</summary>
        private static WorkerOverrideClientDetailsModel? StoredDetails(ApplicationAnswers row) =>
            row.ClientDetails?.Deserialize<WorkerOverrideClientDetailsModel>(DetailsJson);

        private static string? Given(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;

        /// <summary>
        /// The client's first and last name: from the details kept on the row,
        /// or for a row started before MYSS-392, from its answers so far. Null
        /// when it has neither.
        /// </summary>
        private static string? ClientName(ApplicationAnswers row)
        {
            WorkerOverrideClientDetailsModel? stored = StoredDetails(row);
            JsonElement answers = row.Answers.RootElement;
            string?[] parts = stored is null
                ? [Text(answers, "firstName"), Text(answers, "lastName")]
                : [stored.FirstName, stored.LastName];
            string name = string.Join(
                ' ',
                parts
                    .Where(part => part is not null)
                    .Select(part => part!.Trim()));
            return name.Length > 0 ? name : null;
        }

        private static string? Text(JsonElement answers, string key) =>
            answers.ValueKind == JsonValueKind.Object
                && answers.TryGetProperty(key, out JsonElement value)
                && value.ValueKind == JsonValueKind.String
                && !string.IsNullOrWhiteSpace(value.GetString())
                    ? value.GetString()
                    : null;

        /// <summary>True when the key is missing, null or blank; an answer of another kind is a wrong answer, not none.</summary>
        private static bool Unanswered(JsonElement answers, string key) =>
            answers.ValueKind != JsonValueKind.Object
            || !answers.TryGetProperty(key, out JsonElement value)
            || value.ValueKind == JsonValueKind.Null
            || (value.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(value.GetString()));

        private static void Require(string? value, string field, List<ValidationErrorModel> errors)
        {
            if (value is null)
            {
                errors.Add(Error(field, ValidationKeywords.FieldRequired, "This field is required."));
            }
        }

        private static void Check(bool valid, string field, string? keyword, string? message, List<ValidationErrorModel> errors)
        {
            if (!valid)
            {
                errors.Add(Error(field, keyword ?? ValidationKeywords.FieldRequired, message ?? "This field is required."));
            }
        }

        private static ValidationErrorModel Error(string field, string keyword, string message) =>
            new() { Field = field, Keyword = keyword, Message = message };

        private string RequireIdir()
        {
            CurrentUser user = _currentUserAccessor.User;
            if (!user.IsAuthenticated || string.IsNullOrWhiteSpace(user.IdirUsername))
            {
                throw new InvalidOperationException("An IDIR identity is required for a worker override.");
            }

            return user.IdirUsername;
        }

        /// <summary>
        /// A save to a draft, or to one returned for more information: the row
        /// must still be one a worker may change, at the version the caller
        /// read. <paramref name="change"/> then changes the row, or refuses
        /// with the result to return, and the save takes the next version, so
        /// of two workers saving one draft only one lands.
        /// </summary>
        private async Task<WorkerOverrideResultModel> SaveDraftAsync(
            Guid id,
            int version,
            Func<ApplicationAnswers, Task<WorkerOverrideResultModel?>> change,
            CancellationToken cancellationToken)
        {
            RequireIdir();
            ApplicationAnswers? row = await FindAsync(id, track: true, cancellationToken);
            if (row is null)
            {
                return WorkerOverrideResultModel.NotFound();
            }

            ApplicationState state = ApplicationProjection.Fold(await _eventStore.LoadAsync(id, cancellationToken));
            if (!ApplicationProjection.CanSave(state))
            {
                return WorkerOverrideResultModel.NotEditable(row.Version);
            }

            if (row.Version != version)
            {
                return WorkerOverrideResultModel.StaleVersion(row.Version);
            }

            WorkerOverrideResultModel? refused = await change(row);
            if (refused is not null)
            {
                return refused;
            }

            row.Version = version + 1;
            row.UpdatedAt = _timeProvider.GetUtcNow();
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            catch (DbUpdateConcurrencyException)
            {
                return WorkerOverrideResultModel.StaleVersion(currentVersion: null);
            }

            return WorkerOverrideResultModel.Ok(ToModel(row, state, spec: null, accountId: null));
        }

        private Task<ApplicationAnswers?> FindAsync(Guid id, bool track, CancellationToken cancellationToken)
        {
            // Not owner-scoped: every worker may open every worker override
            // application. Never a citizen's, though, even on the same form.
            IQueryable<ApplicationAnswers> query = _dbContext.Applications;
            if (!track)
            {
                query = query.AsNoTracking();
            }

            return query.SingleOrDefaultAsync(a => a.Id == id && a.Channel == RequestChannels.WorkerOverride, cancellationToken);
        }

        /// <summary>
        /// The spec version the application is pinned to, resolved for its
        /// channel. Null when the content engine no longer has that version.
        /// </summary>
        private async Task<FormSpecModel?> PinnedSpecAsync(ApplicationAnswers row, CancellationToken cancellationToken)
        {
            FormSpecModel? spec = await _formSpecProvider.GetVersionAsync(row.FormSpecId, row.FormSpecVersion, cancellationToken);
            return spec is null ? null : ChannelSpec.Resolve(spec, row.Channel);
        }

        private static WorkerOverrideApplicationModel ToModel(
            ApplicationAnswers row,
            ApplicationState state,
            FormSpecModel? spec,
            Guid? accountId)
        {
            return new WorkerOverrideApplicationModel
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
                Answers = row.Answers.RootElement.Clone(),
                Spec = spec,
                AccountId = accountId,
                Client = StoredDetails(row),
            };
        }
    }
}
