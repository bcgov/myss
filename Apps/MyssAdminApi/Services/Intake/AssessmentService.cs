namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;
    using System.Linq;
    using System.Text.Json;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Configuration;
    using Microsoft.Extensions.Logging;
    using Myss.Common.Auth;
    using Myss.Common.Content;
    using Myss.Data;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;

    /// <summary>
    /// The worker assessment workspace: one submission of an application with
    /// its answers grouped into sections and marked, and the marks themselves.
    /// </summary>
    public interface IAssessmentService
    {
        /// <summary>Reads the workspace for one submission.</summary>
        /// <param name="id">The application.</param>
        /// <param name="submission">The submission number; null for the latest.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok, NotFound or SpecUnavailable.</returns>
        Task<AssessmentResult> GetAsync(Guid id, int? submission, CancellationToken cancellationToken);

        /// <summary>Sets or clears the mark on one answer of the latest submission.</summary>
        /// <param name="id">The application.</param>
        /// <param name="key">The answer's path.</param>
        /// <param name="mark">A known mark, or null to clear it.</param>
        /// <param name="submission">The submission the worker is looking at.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Ok with the latest workspace, or why not.</returns>
        Task<AssessmentResult> MarkAsync(Guid id, string key, string? mark, int submission, CancellationToken cancellationToken);
    }

    /// <summary>
    /// Works out everything the workspace shows from the application's fold,
    /// its pinned form (resolved for its channel), the applicant's profile and
    /// the attachments table, so the browser only draws it. A mark is an
    /// <see cref="ApplicationEventTypes.AnswerMarked"/> event; the caller sends
    /// no stream version, so a write that loses a race is retried after the
    /// rules are checked again. Answers, marks and notes are never logged.
    /// </summary>
    public class AssessmentService : IAssessmentService
    {
        /// <summary>The setting that names the component property holding a question's eligibility category.</summary>
        public const string CategoryPropertySetting = "Review:EligibilityCategoryProperty";

        /// <summary>What a change shows for a file whose record no longer exists.</summary>
        internal const string FileNoLongerAvailable = "File no longer available";

        /// <summary>How many times a mark is tried when other writes land first.</summary>
        internal const int MarkAttempts = 5;

        private readonly ILogger<AssessmentService> _logger;
        private readonly IntakeDbContext _intakeDbContext;
        private readonly AttachmentsDbContext _attachmentsDbContext;
        private readonly FormsDbContext _formsDbContext;
        private readonly IEventStore _eventStore;
        private readonly IFormSpecProvider _formSpecProvider;
        private readonly ICurrentUserAccessor _currentUserAccessor;
        private readonly string _categoryProperty;

        /// <summary>Initializes a new instance of the <see cref="AssessmentService"/> class.</summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="intakeDbContext">Injected intake context.</param>
        /// <param name="attachmentsDbContext">Injected attachments context.</param>
        /// <param name="formsDbContext">Injected forms context (applicant profiles).</param>
        /// <param name="eventStore">Injected event store.</param>
        /// <param name="formSpecProvider">Injected form spec provider.</param>
        /// <param name="currentUserAccessor">Injected caller accessor.</param>
        /// <param name="configuration">Injected configuration.</param>
        public AssessmentService(
            ILogger<AssessmentService> logger,
            IntakeDbContext intakeDbContext,
            AttachmentsDbContext attachmentsDbContext,
            FormsDbContext formsDbContext,
            IEventStore eventStore,
            IFormSpecProvider formSpecProvider,
            ICurrentUserAccessor currentUserAccessor,
            IConfiguration configuration)
        {
            ArgumentNullException.ThrowIfNull(configuration);
            _logger = logger;
            _intakeDbContext = intakeDbContext;
            _attachmentsDbContext = attachmentsDbContext;
            _formsDbContext = formsDbContext;
            _eventStore = eventStore;
            _formSpecProvider = formSpecProvider;
            _currentUserAccessor = currentUserAccessor;
            string? configured = configuration[CategoryPropertySetting];
            _categoryProperty = string.IsNullOrWhiteSpace(configured) ? ReviewQuestions.DefaultCategoryProperty : configured.Trim();
        }

        /// <inheritdoc/>
        public async Task<AssessmentResult> GetAsync(Guid id, int? submission, CancellationToken cancellationToken)
        {
            Loaded? loaded = await LoadAsync(id, cancellationToken);
            if (loaded is null)
            {
                return new AssessmentResult(AssessmentOutcome.NotFound);
            }

            int number = submission ?? loaded.State.Submissions.Count;
            if (number < 1 || number > loaded.State.Submissions.Count)
            {
                return new AssessmentResult(AssessmentOutcome.NotFound);
            }

            return await BuildAsync(loaded, number, new SpecCache(_formSpecProvider), cancellationToken);
        }

        /// <inheritdoc/>
        public async Task<AssessmentResult> MarkAsync(Guid id, string key, string? mark, int submission, CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(key);
            string idir = RequireIdir();
            SpecCache specs = new(_formSpecProvider);
            for (int attempt = 1; ; attempt++)
            {
                Loaded? loaded = await LoadAsync(id, cancellationToken);
                if (loaded is null)
                {
                    return new AssessmentResult(AssessmentOutcome.NotFound);
                }

                ApplicationState state = loaded.State;
                int latest = state.Submissions.Count;
                if (submission < 1 || submission > latest)
                {
                    return new AssessmentResult(AssessmentOutcome.UnknownKey);
                }

                if (submission < latest)
                {
                    return new AssessmentResult(AssessmentOutcome.Superseded);
                }

                if (ApplicationProjection.IsAssignedToAnother(state, idir))
                {
                    return new AssessmentResult(AssessmentOutcome.AssignedToAnother, Assignee: state.Assignee);
                }

                if (!ApplicationProjection.CanMark(state, idir))
                {
                    return new AssessmentResult(AssessmentOutcome.NotAllowed);
                }

                ApplicationSubmission current = state.Submissions[^1];
                IReadOnlyList<ReviewQuestion>? questions = await QuestionsAsync(loaded.Row, current, specs, cancellationToken);
                if (questions is null)
                {
                    return new AssessmentResult(AssessmentOutcome.SpecUnavailable);
                }

                if (!questions.Any(q => string.Equals(q.Key, key, StringComparison.Ordinal)))
                {
                    return new AssessmentResult(AssessmentOutcome.UnknownKey);
                }

                string? existing = current.Marks.TryGetValue(key, out AnswerMark? held) ? held.Mark : null;
                if (string.Equals(existing, mark, StringComparison.Ordinal))
                {
                    return await BuildAsync(loaded, latest, specs, cancellationToken);
                }

                try
                {
                    await _eventStore.AppendAsync(
                        id,
                        loaded.StreamVersion,
                        [new AnswerMarkedPayload { Key = key, Mark = mark, Submission = submission }.ToEvent()],
                        ApplicationActors.Worker(idir),
                        cancellationToken);
                }
                catch (ConcurrencyException ex) when (attempt < MarkAttempts)
                {
                    _logger.LogInformation(ex, "A mark on application {ApplicationId} lost a race; checking again (attempt {Attempt})", id, attempt);
                    continue;
                }
                catch (ConcurrencyException ex)
                {
                    _logger.LogWarning(ex, "A mark on application {ApplicationId} lost {Attempts} races; the caller reloads", id, attempt);
                    return new AssessmentResult(AssessmentOutcome.Conflict);
                }

                // Who marked is worth a line; the answer, the key and the mark are not logged.
                _logger.LogInformation("Worker {Idir} marked an answer on application {ApplicationId}", idir, id);
                Loaded after = (await LoadAsync(id, cancellationToken))!;
                return await BuildAsync(after, after.State.Submissions.Count, specs, cancellationToken);
            }
        }

        private async Task<AssessmentResult> BuildAsync(Loaded loaded, int number, SpecCache specs, CancellationToken cancellationToken)
        {
            ApplicationState state = loaded.State;
            ApplicationSubmission shown = state.Submissions[number - 1];
            IReadOnlyList<ReviewQuestion>? questions = await QuestionsAsync(loaded.Row, shown, specs, cancellationToken);
            if (questions is null)
            {
                return new AssessmentResult(AssessmentOutcome.SpecUnavailable);
            }

            string idir = RequireIdir();
            bool isLatest = number == state.Submissions.Count;
            List<Attachment> files = await FilesAsync(loaded.Row, cancellationToken);
            Dictionary<string, Attachment> filesById = files.ToDictionary(f => f.Id.ToString(), StringComparer.OrdinalIgnoreCase);

            List<AssessmentSectionModel> sections = ReviewQuestions.Group(questions)
                .Select(section =>
                {
                    List<AssessmentItemModel> items = [.. section.Questions.Select(q => ToItem(q, shown, filesById))];
                    return new AssessmentSectionModel
                    {
                        Id = section.Id,
                        Title = section.Title,
                        Status = ReviewSectionStatuses.Of(items.Select(i => i.Mark)),
                        Items = items,
                    };
                })
                .ToList();

            List<AssessmentUpdateModel> updates = await UpdatesAsync(loaded, files, filesById, specs, cancellationToken);
            ApplicationSubmission latest = state.Submissions[^1];
            return new AssessmentResult(AssessmentOutcome.Ok, new AssessmentWorkspaceModel
            {
                Id = loaded.Row.Id,
                ReferenceNumber = ApplicationReference.From(loaded.Row.Id),
                Status = state.StatusCode,
                StreamVersion = state.Version,
                Assignee = state.Assignee,
                AssignedToMe = state.Assignee is not null && string.Equals(state.Assignee, idir, StringComparison.OrdinalIgnoreCase),
                CanPickUp = ApplicationProjection.AvailableWorkerActions(state, idir).Contains(WorkerActions.Review, StringComparer.Ordinal),
                CanMark = isLatest && ApplicationProjection.CanMark(state, idir),
                CanAddNote = ApplicationProjection.CanAddNote(state, idir),
                Contact = await ContactAsync(loaded.Row.OwnerSubject, cancellationToken),
                SubmittedAt = latest.SubmittedAt,
                SubmittedBy = Actor(latest.Actor),
                UpdatedAt = updates.Count > 0 ? updates[0].OccurredAt : latest.SubmittedAt,
                Submissions = [.. state.Submissions.Select(s => new AssessmentSubmissionModel
                {
                    Number = s.Number,
                    SubmittedAt = s.SubmittedAt,
                    SubmittedBy = Actor(s.Actor),
                })],
                Submission = number,
                IsLatest = isLatest,
                Sections = sections,
                Notes = [.. state.Notes.Reverse().Select(n => new ReviewNoteModel { Text = n.Text, Author = n.AuthorIdir, CreatedAt = n.CreatedAt })],
                Updates = updates,
            });
        }

        private static AssessmentItemModel ToItem(ReviewQuestion question, ApplicationSubmission submission, Dictionary<string, Attachment> files)
        {
            AnswerMark? mark = submission.Marks.GetValueOrDefault(question.Key);
            return new AssessmentItemModel
            {
                Key = question.Key,
                Label = question.Label,
                RowLabel = question.RowLabel,
                Kind = question.IsDocuments ? AssessmentItemModel.Documents : AssessmentItemModel.Answer,
                Value = question.Value,
                Files = [.. question.FileIds.Select(fileId =>
                {
                    Attachment? file = files.GetValueOrDefault(fileId);
                    return new AssessmentFileModel
                    {
                        Id = fileId,
                        FileName = file?.FileName,
                        Available = file?.Status == AttachmentStatus.Released,
                    };
                })],
                Mark = mark?.Mark,
                MarkedBy = mark?.MarkedBy,
                MarkedAt = mark?.MarkedAt,
            };
        }

        /// <summary>
        /// Latest Updates, newest first: the history, the notes, the answers
        /// each resubmission changed, the applicant's files each submission
        /// newly added, and the ID documents workers uploaded. Marks are not in it.
        /// </summary>
        private async Task<List<AssessmentUpdateModel>> UpdatesAsync(
            Loaded loaded,
            List<Attachment> files,
            Dictionary<string, Attachment> filesById,
            SpecCache specs,
            CancellationToken cancellationToken)
        {
            ApplicationState state = loaded.State;
            List<AssessmentUpdateModel> updates = [];
            updates.AddRange(state.History.Select(h => new AssessmentUpdateModel
            {
                Kind = AssessmentUpdateModel.History,
                Actor = Actor(h.Actor),
                OccurredAt = h.OccurredAt,
                Code = h.Code,
                Changes = [],
            }));
            updates.AddRange(state.Notes.Select(n => new AssessmentUpdateModel
            {
                Kind = AssessmentUpdateModel.Note,
                Actor = new AssessmentActorModel { Kind = AssessmentActorModel.Worker, Idir = n.AuthorIdir },
                OccurredAt = n.CreatedAt,
                Text = n.Text,
                Changes = [],
            }));

            // Null when the previous submission recorded no files (older
            // events): what the next one added cannot then be told apart.
            IReadOnlyList<Guid>? before = [];
            for (int i = 0; i < state.Submissions.Count; i++)
            {
                ApplicationSubmission submission = state.Submissions[i];
                IReadOnlyList<Guid>? recorded = submission.Payload.AttachmentIds;
                if (recorded is not null && before is not null)
                {
                    int added = recorded.Except(before).Count();
                    if (added > 0)
                    {
                        updates.Add(new AssessmentUpdateModel
                        {
                            Kind = AssessmentUpdateModel.DocumentsAdded,
                            Actor = Actor(submission.Actor),
                            OccurredAt = submission.SubmittedAt,
                            DocumentCount = added,
                            Changes = [],
                        });
                    }
                }

                before = recorded;

                if (i > 0)
                {
                    List<AssessmentChangeModel>? changes = await ChangesAsync(loaded.Row, state.Submissions[i - 1], submission, filesById, specs, cancellationToken);
                    if (changes is { Count: > 0 })
                    {
                        updates.Add(new AssessmentUpdateModel
                        {
                            Kind = AssessmentUpdateModel.AnswersChanged,
                            Actor = Actor(submission.Actor),
                            OccurredAt = submission.SubmittedAt,
                            Changes = changes,
                        });
                    }
                }
            }

            updates.AddRange(files
                .Where(f => f.IdSlot is not null
                    && f.UploadedByIdir is not null
                    && f.Status is AttachmentStatus.Released or AttachmentStatus.Superseded)
                .Select(f => new AssessmentUpdateModel
                {
                    Kind = AssessmentUpdateModel.DocumentsAdded,
                    Actor = new AssessmentActorModel { Kind = AssessmentActorModel.Worker, Idir = f.UploadedByIdir },
                    OccurredAt = f.UploadedAt,
                    DocumentCount = 1,
                    Changes = [],
                }));

            // Stable, so of two entries at the same moment the later one stays first.
            return [.. updates.Select((u, index) => (u, index)).OrderByDescending(x => x.u.OccurredAt).ThenByDescending(x => x.index).Select(x => x.u)];
        }

        /// <summary>
        /// The answers that differ between two submissions, as text, in the
        /// later form's order, then any shown only on the earlier one. Null
        /// when a form cannot be read; the list then leaves the change out
        /// rather than failing the whole page.
        /// </summary>
        private async Task<List<AssessmentChangeModel>?> ChangesAsync(
            ApplicationAnswers row,
            ApplicationSubmission earlier,
            ApplicationSubmission later,
            Dictionary<string, Attachment> files,
            SpecCache specs,
            CancellationToken cancellationToken)
        {
            IReadOnlyList<ReviewQuestion>? from = await QuestionsAsync(row, earlier, specs, cancellationToken);
            IReadOnlyList<ReviewQuestion>? to = await QuestionsAsync(row, later, specs, cancellationToken);
            if (from is null || to is null)
            {
                return null;
            }

            Dictionary<string, ReviewQuestion> fromByKey = from.ToDictionary(q => q.Key, StringComparer.Ordinal);
            HashSet<string> toKeys = [.. to.Select(q => q.Key)];
            List<AssessmentChangeModel> changes = [];
            foreach (ReviewQuestion question in to.Concat(from.Where(q => !toKeys.Contains(q.Key))))
            {
                if (AnswerPaths.Same(
                    AnswerPaths.Resolve(earlier.Payload.Answers, question.Key),
                    AnswerPaths.Resolve(later.Payload.Answers, question.Key)))
                {
                    continue;
                }

                ReviewQuestion? old = fromByKey.GetValueOrDefault(question.Key);
                ReviewQuestion? now = toKeys.Contains(question.Key) ? question : null;
                changes.Add(new AssessmentChangeModel
                {
                    Label = question.Label,
                    RowLabel = question.RowLabel,
                    From = old is null ? null : Text(old, files),
                    To = now is null ? null : Text(now, files),
                });
            }

            return changes;
        }

        private static string? Text(ReviewQuestion question, Dictionary<string, Attachment> files)
        {
            if (!question.IsDocuments)
            {
                return question.Value;
            }

            List<string> names = [.. question.FileIds.Select(id => files.GetValueOrDefault(id)?.FileName ?? FileNoLongerAvailable)];
            return names.Count > 0 ? string.Join(", ", names) : null;
        }

        private async Task<IReadOnlyList<ReviewQuestion>?> QuestionsAsync(
            ApplicationAnswers row,
            ApplicationSubmission submission,
            SpecCache specs,
            CancellationToken cancellationToken)
        {
            FormSpecModel? published = await specs.GetAsync(row.FormSpecId, submission.Payload.FormSpecVersion, cancellationToken);
            if (published is null)
            {
                return null;
            }

            JsonElement spec = ChannelSpec.Resolve(published, row.Channel).Spec;
            return ReviewQuestions.List(spec, submission.Payload.Answers, _categoryProperty);
        }

        /// <summary>Every attachment row on the application, whatever its status, for names, availability and worker uploads.</summary>
        private Task<List<Attachment>> FilesAsync(ApplicationAnswers row, CancellationToken cancellationToken) =>
            _attachmentsDbContext.Attachments
                .AsNoTracking()
                .Where(a => a.SubmissionId == row.Id && a.OwnerSubject == row.OwnerSubject)
                .OrderBy(a => a.UploadedAt)
                .ToListAsync(cancellationToken);

        /// <summary>The applicant's name and how to reach them: a phone number first, else the email address.</summary>
        private async Task<AssessmentContactModel> ContactAsync(string subject, CancellationToken cancellationToken)
        {
            MyssUserProfile? profile = await _formsDbContext.MyssUserProfiles
                .AsNoTracking()
                .Include(p => p.Phones)
                .FirstOrDefaultAsync(p => p.Subject == subject, cancellationToken);
            if (profile is null)
            {
                return new AssessmentContactModel();
            }

            string name = $"{profile.FirstName} {profile.LastName}".Trim();
            string? phone = !string.IsNullOrWhiteSpace(profile.Phone)
                ? profile.Phone.Trim()
                : profile.Phones.OrderBy(p => p.Position).Select(p => p.Number).FirstOrDefault(n => !string.IsNullOrWhiteSpace(n))?.Trim();
            (string? method, string? value) = phone is not null
                ? ("PHONE", phone)
                : !string.IsNullOrWhiteSpace(profile.Email) ? ("EMAIL", profile.Email.Trim()) : ((string?)null, (string?)null);
            return new AssessmentContactModel { Name = name.Length > 0 ? name : null, Method = method, Value = value };
        }

        private async Task<Loaded?> LoadAsync(Guid id, CancellationToken cancellationToken)
        {
            ApplicationAnswers? row = await _intakeDbContext.Applications
                .AsNoTracking()
                .SingleOrDefaultAsync(a => a.Id == id && ReviewService.QueuedForms.Contains(a.FormSpecId), cancellationToken);
            if (row is null)
            {
                return null;
            }

            EventStream stream = await _eventStore.LoadAsync(id, cancellationToken);
            ApplicationState state = ApplicationProjection.Fold(stream);

            // A draft does not exist as far as a worker is concerned.
            return state.SubmittedAt is null || state.Submissions.Count == 0 ? null : new Loaded(row, state, stream.Version);
        }

        private string RequireIdir()
        {
            CurrentUser user = _currentUserAccessor.User;
            if (!user.IsAuthenticated || string.IsNullOrWhiteSpace(user.IdirUsername))
            {
                throw new InvalidOperationException("An IDIR identity is required to assess an application.");
            }

            return user.IdirUsername;
        }

        /// <summary>An event's actor as the workspace shows it: a worker by IDIR, never the applicant's subject.</summary>
        private static AssessmentActorModel Actor(string actor)
        {
            string? idir = ApplicationActors.IdirOf(actor);
            string kind = idir is not null
                ? AssessmentActorModel.Worker
                : actor.StartsWith(ApplicationActors.ApplicantPrefix, StringComparison.Ordinal)
                    ? AssessmentActorModel.Applicant
                    : AssessmentActorModel.System;
            return new AssessmentActorModel { Kind = kind, Idir = idir };
        }

        private sealed record Loaded(ApplicationAnswers Row, ApplicationState State, int StreamVersion);

        /// <summary>Each form version read once per request.</summary>
        private sealed class SpecCache(IFormSpecProvider provider)
        {
            private readonly Dictionary<(string, int), FormSpecModel?> _specs = [];

            public async Task<FormSpecModel?> GetAsync(string formSpecId, int version, CancellationToken cancellationToken)
            {
                if (!_specs.TryGetValue((formSpecId, version), out FormSpecModel? spec))
                {
                    spec = await provider.GetVersionAsync(formSpecId, version, cancellationToken);
                    _specs[(formSpecId, version)] = spec;
                }

                return spec;
            }
        }
    }
}
