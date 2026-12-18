namespace Myss.Api.Tests.Services
{
    using System.Text.Json;
    using Myss.Api.Intake;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;

    /// <summary>
    /// The fold is a table: same events, same state. Nothing here touches a
    /// database, which is the point of computing state instead of storing it.
    /// </summary>
    public class ApplicationProjectionTests
    {
        private static readonly DateTimeOffset When = new(2026, 9, 28, 12, 0, 0, TimeSpan.Zero);

        [Fact]
        public void AnEmptyStream_IsADraftAtVersionZero()
        {
            ApplicationState state = ApplicationProjection.Fold(EventStream.Empty);

            Assert.Equal(ApplicationStatus.Draft, state.Status);
            Assert.Equal(ApplicationStatusCodes.Draft, state.StatusCode);
            Assert.Equal(0, state.Version);
            Assert.Null(state.SubmittedAt);
            Assert.True(ApplicationProjection.CanSave(state));
            Assert.True(ApplicationProjection.CanSubmit(state));
        }

        [Fact]
        public void ASubmittedEvent_MakesItSubmittedWithThePayloadAnswers()
        {
            EventStream stream = new([Submitted(1, """{"firstName":"Ada","lastName":"Lovelace"}""")]);

            ApplicationState state = ApplicationProjection.Fold(stream);

            Assert.Equal(ApplicationStatus.Submitted, state.Status);
            Assert.Equal(ApplicationStatusCodes.Submitted, state.StatusCode);
            Assert.Equal(1, state.Version);
            Assert.Equal(When, state.SubmittedAt);
            Assert.Equal("Ada", state.Submitted!.Answers.GetProperty("firstName").GetString());
            Assert.Equal(3, state.Submitted.FormSpecVersion);
            Assert.False(ApplicationProjection.CanSave(state));
            Assert.False(ApplicationProjection.CanSubmit(state));
        }

        [Fact]
        public void AnEventTheFoldDoesNotKnow_LeavesTheStateAloneButMovesTheVersion()
        {
            EventStream stream = new(
            [
                Submitted(1, """{"firstName":"Ada","lastName":"Lovelace"}"""),
                new StoredEvent(2, "SomethingLater", JsonDocument.Parse("""{"eventVersion":1}""").RootElement, "worker:MWORKER", When),
            ]);

            ApplicationState state = ApplicationProjection.Fold(stream);

            Assert.Equal(ApplicationStatus.Submitted, state.Status);
            Assert.Equal(2, state.Version);
        }

        [Fact]
        public void APickUp_PutsItUnderReviewAssignedToThatWorker()
        {
            ApplicationState state = ApplicationProjection.Fold(new([Ada(1), Marker(2, ApplicationEventTypes.PickedUp)]));

            Assert.Equal(ApplicationStatus.UnderReview, state.Status);
            Assert.Equal(ApplicationStatusCodes.UnderReview, state.StatusCode);
            Assert.Equal("MWORKER", state.Assignee);
            Assert.Equal(2, state.Version);
            Assert.False(ApplicationProjection.IsInQueue(state));
            Assert.False(ApplicationProjection.CanSave(state));
        }

        [Fact]
        public void TheFirstSlicesReviewStarted_FoldsAsAPickUpByItsActor()
        {
            // Files reviewed before assignment existed keep a sensible state.
            ApplicationState state = ApplicationProjection.Fold(new([Ada(1), Marker(2, ApplicationEventTypes.ReviewStarted)]));

            Assert.Equal(ApplicationStatus.UnderReview, state.Status);
            Assert.Equal("MWORKER", state.Assignee);
        }

        [Fact]
        public void TheDecisions_FoldInOrderClearTheAssigneeAndKeepTheSubmittedAnswers()
        {
            StoredEvent submitted = Ada(1);
            StoredEvent pickUp = Marker(2, ApplicationEventTypes.PickedUp);

            ApplicationState accepted = ApplicationProjection.Fold(new([submitted, pickUp, Marker(3, ApplicationEventTypes.Accepted)]));
            ApplicationState denied = ApplicationProjection.Fold(new([submitted, pickUp, Marker(3, ApplicationEventTypes.Denied)]));
            ApplicationState escalated = ApplicationProjection.Fold(new([submitted, pickUp, Marker(3, ApplicationEventTypes.Escalated)]));
            ApplicationState returned = ApplicationProjection.Fold(new([submitted, pickUp, Marker(3, ApplicationEventTypes.MoreInfoRequested)]));

            Assert.Equal(ApplicationStatusCodes.Accepted, accepted.StatusCode);
            Assert.Equal(ApplicationStatusCodes.Denied, denied.StatusCode);
            Assert.Equal(ApplicationStatusCodes.Escalated, escalated.StatusCode);
            Assert.Equal(ApplicationStatusCodes.Returned, returned.StatusCode);
            Assert.All([accepted, denied, escalated, returned], s => Assert.Null(s.Assignee));
            Assert.All([accepted, denied, escalated, returned], s => Assert.Equal("Ada", s.Submitted!.Answers.GetProperty("firstName").GetString()));
            Assert.All([accepted, denied, escalated, returned], s => Assert.Equal(When, s.SubmittedAt));
            Assert.Equal(When, returned.ReturnedAt);
        }

        [Fact]
        public void AReturn_IsEditableAgainAndInTheQueue_AndAResubmitTakesTheNewAnswers()
        {
            StoredEvent[] returned = [Ada(1), Marker(2, ApplicationEventTypes.PickedUp), Marker(3, ApplicationEventTypes.MoreInfoRequested)];
            ApplicationState atReturn = ApplicationProjection.Fold(new(returned));
            ApplicationState resubmitted = ApplicationProjection.Fold(new([.. returned, Submission(4, ApplicationEventTypes.Resubmitted, """{"firstName":"Augusta","lastName":"King"}""")]));

            Assert.True(ApplicationProjection.CanSave(atReturn));
            Assert.True(ApplicationProjection.CanSubmit(atReturn));
            Assert.True(ApplicationProjection.IsInQueue(atReturn));
            Assert.Empty(ApplicationProjection.AvailableWorkerActions(atReturn, "MWORKER"));
            Assert.Equal(ApplicationEventTypes.Resubmitted, ApplicationProjection.SubmitEventFor(atReturn));
            Assert.Equal(ApplicationEventTypes.Submitted, ApplicationProjection.SubmitEventFor(ApplicationState.Seed));

            Assert.Equal(ApplicationStatusCodes.Resubmitted, resubmitted.StatusCode);
            Assert.Equal("Augusta", resubmitted.Submitted!.Answers.GetProperty("firstName").GetString());
            Assert.Equal(When, resubmitted.SubmittedAt);
            Assert.False(ApplicationProjection.CanSave(resubmitted));
            Assert.True(ApplicationProjection.IsInQueue(resubmitted));
            Assert.Equal([WorkerActions.Review], ApplicationProjection.AvailableWorkerActions(resubmitted, "MWORKER"));
        }

        [Fact]
        public void ARelease_PutsItBackAsItWasQueued()
        {
            StoredEvent pickUp = Marker(2, ApplicationEventTypes.PickedUp);
            ApplicationState fromSubmitted = ApplicationProjection.Fold(new([Ada(1), pickUp, Marker(3, ApplicationEventTypes.Released)]));
            ApplicationState fromResubmitted = ApplicationProjection.Fold(new(
            [
                Ada(1),
                pickUp,
                Marker(3, ApplicationEventTypes.MoreInfoRequested),
                Submission(4, ApplicationEventTypes.Resubmitted, """{"firstName":"Ada","lastName":"King"}"""),
                Marker(5, ApplicationEventTypes.PickedUp),
                Marker(6, ApplicationEventTypes.Released),
            ]));

            Assert.Equal(ApplicationStatus.Submitted, fromSubmitted.Status);
            Assert.Null(fromSubmitted.Assignee);
            Assert.Equal(ApplicationStatus.Resubmitted, fromResubmitted.Status);
        }

        [Fact]
        public void PromotionOutcomes_KeepAcceptedOrMarkTheFailure()
        {
            StoredEvent[] accepted = [Ada(1), Marker(2, ApplicationEventTypes.PickedUp), Marker(3, ApplicationEventTypes.Accepted)];
            ApplicationState promoted = ApplicationProjection.Fold(new([.. accepted, Marker(4, ApplicationEventTypes.Promoted, "system:promotion")]));
            ApplicationState failed = ApplicationProjection.Fold(new(
            [
                .. accepted,
                new StoredEvent(4, ApplicationEventTypes.PromotionFailed, new PromotionFailedPayload { Reason = "Down." }.ToEvent().Payload, "system:promotion", When),
            ]));

            Assert.Equal(ApplicationStatusCodes.Accepted, promoted.StatusCode);
            Assert.Equal(ApplicationStatusCodes.PromotionFailed, failed.StatusCode);
            Assert.Empty(ApplicationProjection.AvailableWorkerActions(failed, "MWORKER"));
            Assert.Equal(ApplicationHistoryCodes.PromotionFailed, failed.History[^1].Code);
        }

        [Fact]
        public void Notes_AreKeptInOrderAndLeaveTheStatusAlone()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Ada(1),
                Marker(2, ApplicationEventTypes.PickedUp),
                Note(3, "Called the applicant."),
                Note(4, "Waiting on a document."),
            ]));

            Assert.Equal(ApplicationStatus.UnderReview, state.Status);
            Assert.Equal(["Called the applicant.", "Waiting on a document."], state.Notes.Select(n => n.Text));
            Assert.All(state.Notes, n => Assert.Equal("MWORKER", n.AuthorIdir));
            Assert.DoesNotContain(state.History, h => h.Code == "NOTE");
            Assert.Equal(4, state.Version);
        }

        [Fact]
        public void TheHistory_RecordsEachMoveWithItsCodeAndActor()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Ada(1),
                Marker(2, ApplicationEventTypes.PickedUp),
                Marker(3, ApplicationEventTypes.MoreInfoRequested),
                Submission(4, ApplicationEventTypes.Resubmitted, """{"firstName":"Ada","lastName":"King"}"""),
                Marker(5, ApplicationEventTypes.PickedUp),
                Marker(6, ApplicationEventTypes.Escalated),
            ]));

            Assert.Equal(
                [
                    ApplicationHistoryCodes.Submit,
                    ApplicationHistoryCodes.PickUp,
                    ApplicationHistoryCodes.RequestMoreInfo,
                    ApplicationHistoryCodes.Resubmit,
                    ApplicationHistoryCodes.PickUp,
                    ApplicationHistoryCodes.Escalate,
                ],
                state.History.Select(h => h.Code));
            Assert.Equal("applicant:mock-alice", state.History[0].Actor);
            Assert.Equal("worker:MWORKER", state.History[^1].Actor);
        }

        [Fact]
        public void WorkerActions_AreComputedFromStateAndTheCaller()
        {
            StoredEvent submitted = Ada(1);
            ApplicationState underReview = ApplicationProjection.Fold(new([submitted, Marker(2, ApplicationEventTypes.PickedUp)]));

            Assert.Empty(ApplicationProjection.AvailableWorkerActions(ApplicationState.Seed, "MWORKER"));
            Assert.Equal([WorkerActions.Review], ApplicationProjection.AvailableWorkerActions(ApplicationProjection.Fold(new([submitted])), "MWORKER"));
            Assert.Equal(
                [WorkerActions.RequestMoreInfo, WorkerActions.Escalate, WorkerActions.Deny, WorkerActions.Accept, WorkerActions.Release],
                ApplicationProjection.AvailableWorkerActions(underReview, "MWORKER"));
            Assert.Equal(
                ApplicationProjection.AvailableWorkerActions(underReview, "MWORKER"),
                ApplicationProjection.AvailableWorkerActions(underReview, "mworker"));
            Assert.Empty(ApplicationProjection.AvailableWorkerActions(underReview, "MADMIN"));
            Assert.True(ApplicationProjection.CanAddNote(underReview, "MWORKER"));
            Assert.False(ApplicationProjection.CanAddNote(underReview, "MADMIN"));
            Assert.True(ApplicationProjection.IsAssignedToAnother(underReview, "MADMIN"));
            Assert.False(ApplicationProjection.IsAssignedToAnother(underReview, "MWORKER"));
            foreach (string terminal in new[] { ApplicationEventTypes.Accepted, ApplicationEventTypes.Denied, ApplicationEventTypes.Escalated })
            {
                ApplicationState decided = ApplicationProjection.Fold(new([submitted, Marker(2, ApplicationEventTypes.PickedUp), Marker(3, terminal)]));
                Assert.Empty(ApplicationProjection.AvailableWorkerActions(decided, "MWORKER"));
                Assert.False(ApplicationProjection.CanAddNote(decided, "MWORKER"));
            }
        }

        [Fact]
        public void TheReferenceNumber_IsDerivedFromTheIdAndStable()
        {
            var id = Guid.Parse("3f9a2c1b-0000-4000-8000-000000000000");

            Assert.Equal("IA-3F9A2C1B", ApplicationReference.From(id));
            Assert.Equal(ApplicationReference.From(id), ApplicationReference.From(id));
        }

        [Fact]
        public void ASubmittedPayload_RoundTripsThroughTheEvent()
        {
            var payload = new SubmittedPayload
            {
                FormSpecVersion = 2,
                Answers = JsonDocument.Parse("""{"lastName":"Byron"}""").RootElement,
            };

            DomainEvent evt = payload.ToEvent();
            SubmittedPayload back = SubmittedPayload.From(evt.Payload);

            Assert.Equal(ApplicationEventTypes.Submitted, evt.Type);
            Assert.Equal(SubmittedPayload.CurrentEventVersion, evt.Payload.GetProperty("eventVersion").GetInt32());
            Assert.Equal(2, back.FormSpecVersion);
            Assert.Equal("Byron", back.Answers.GetProperty("lastName").GetString());
        }

        private static StoredEvent Marker(int version, string type, string actor = "worker:MWORKER")
        {
            return new StoredEvent(version, type, new MarkerPayload().ToEvent(type).Payload, actor, When);
        }

        [Fact]
        public void Withdrawal_IsAllowedOnlyInTheThreeApplicantStatuses()
        {
            foreach (ApplicationStatus status in Enum.GetValues<ApplicationStatus>())
            {
                ApplicationState state = ApplicationState.Seed with { Status = status };
                Assert.Equal(
                    status is ApplicationStatus.Draft or ApplicationStatus.Submitted or ApplicationStatus.Returned,
                    ApplicationProjection.CanWithdraw(state));
            }
        }

        [Theory]
        [InlineData(false)]
        [InlineData(true)]
        public void Withdrawal_IsTerminalAndKeepsTheSubmissionAndAuditTrail(bool wasSubmitted)
        {
            StoredEvent[] previous = wasSubmitted ? [Ada(1)] : [];
            ApplicationState state = ApplicationProjection.Fold(new(
                [.. previous, Marker(previous.Length + 1, ApplicationEventTypes.Withdrawn, "applicant:mock-alice")]));

            Assert.Equal(ApplicationStatus.Withdrawn, state.Status);
            Assert.Equal(ApplicationStatusCodes.Withdrawn, state.StatusCode);
            Assert.Equal(previous.Length + 1, state.Version);
            Assert.Equal(wasSubmitted ? When : (DateTimeOffset?)null, state.SubmittedAt);
            if (wasSubmitted)
            {
                Assert.Equal("Ada", state.Submitted!.Answers.GetProperty("firstName").GetString());
            }

            Assert.False(ApplicationProjection.CanSave(state));
            Assert.False(ApplicationProjection.CanSubmit(state));
            Assert.False(ApplicationProjection.CanWithdraw(state));
            Assert.False(ApplicationProjection.IsInQueue(state));
            Assert.False(ApplicationProjection.CanAddNote(state, "MWORKER"));
            Assert.Empty(ApplicationProjection.AvailableWorkerActions(state, "MWORKER"));
            Assert.Equal(ApplicationHistoryCodes.Withdraw, state.History[^1].Code);
            Assert.Equal("applicant:mock-alice", state.History[^1].Actor);
        }

        [Fact]
        public void EverySubmission_IsKeptWithItsSubmitterTimeAndPayload()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"a":"1"}"""),
                Marker(2, ApplicationEventTypes.PickedUp),
                Marker(3, ApplicationEventTypes.MoreInfoRequested),
                Submission(4, ApplicationEventTypes.Resubmitted, """{"a":"2"}"""),
                Marker(5, ApplicationEventTypes.PickedUp),
                Marker(6, ApplicationEventTypes.MoreInfoRequested),
                Submission(7, ApplicationEventTypes.Resubmitted, """{"a":"3"}"""),
            ]));

            Assert.Equal([1, 2, 3], state.Submissions.Select(s => s.Number));
            Assert.Equal(["1", "2", "3"], state.Submissions.Select(s => s.Payload.Answers.GetProperty("a").GetString()));
            Assert.All(state.Submissions, s => Assert.Equal("applicant:mock-alice", s.Actor));
            Assert.Equal(state.Submissions[^1].Payload.Answers.GetProperty("a").GetString(), state.Submitted!.Answers.GetProperty("a").GetString());
        }

        [Fact]
        public void AMark_IsSetReplacedAndCleared_WithWhoAndWhen_AndIsNotHistory()
        {
            DateTimeOffset later = When.AddMinutes(5);
            ApplicationState set = ApplicationProjection.Fold(new([Ada(1), Marker(2, ApplicationEventTypes.PickedUp), Mark(3, "firstName", ReviewMarks.Verified, 1)]));
            ApplicationState replaced = ApplicationProjection.Fold(new(
                [Ada(1), Marker(2, ApplicationEventTypes.PickedUp), Mark(3, "firstName", ReviewMarks.Verified, 1), Mark(4, "firstName", ReviewMarks.Incorrect, 1, "worker:OTHER", later)]));
            ApplicationState cleared = ApplicationProjection.Fold(new(
                [Ada(1), Marker(2, ApplicationEventTypes.PickedUp), Mark(3, "firstName", ReviewMarks.Verified, 1), Mark(4, "firstName", null, 1)]));

            Assert.Equal(new AnswerMark(ReviewMarks.Verified, "MWORKER", When), set.Submissions[0].Marks["firstName"]);
            Assert.Equal(new AnswerMark(ReviewMarks.Incorrect, "OTHER", later), replaced.Submissions[0].Marks["firstName"]);
            Assert.Empty(cleared.Submissions[0].Marks);
            Assert.Equal(4, cleared.Version);
            Assert.Equal([ApplicationHistoryCodes.Submit, ApplicationHistoryCodes.PickUp], replaced.History.Select(h => h.Code));
            Assert.Equal(ApplicationStatus.UnderReview, replaced.Status);
        }

        [Fact]
        public void AMarkOnAnEarlierSubmission_ChangesNothing()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"a":"1"}"""),
                Mark(2, "a", ReviewMarks.Verified, 1),
                Submission(3, ApplicationEventTypes.Resubmitted, """{"a":"2"}"""),
                Mark(4, "a", ReviewMarks.Incorrect, 1),
            ]));

            Assert.Equal(ReviewMarks.Verified, state.Submissions[0].Marks["a"].Mark);
            Assert.Empty(state.Submissions[1].Marks);
        }

        [Fact]
        public void MarksSurviveAReleaseAndAPickUpByAnotherWorker()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Ada(1),
                Marker(2, ApplicationEventTypes.PickedUp),
                Mark(3, "firstName", ReviewMarks.Verified, 1),
                Marker(4, ApplicationEventTypes.Released),
                Marker(5, ApplicationEventTypes.PickedUp, "worker:OTHER"),
            ]));

            Assert.Equal("OTHER", state.Assignee);
            Assert.Equal(ReviewMarks.Verified, state.Submissions[0].Marks["firstName"].Mark);
        }

        [Fact]
        public void AResubmission_KeepsMarksOnUnchangedAnswers_AndClearsChangedOnes_KeepingTheEarlierRecord()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"same":"x","changed":"old","files":["f1","f2"],"swapped":["f1"],"gone":"y"}"""),
                Mark(2, "same", ReviewMarks.Verified, 1),
                Mark(3, "changed", ReviewMarks.Incorrect, 1),
                Mark(4, "files", ReviewMarks.Verified, 1),
                Mark(5, "swapped", ReviewMarks.Verified, 1),
                Mark(6, "gone", ReviewMarks.MissingInformation, 1),
                Submission(7, ApplicationEventTypes.Resubmitted, """{"same":"x","changed":"new","files":["f2","f1"],"swapped":["f3"]}"""),
            ]));

            ApplicationSubmission second = state.Submissions[1];
            Assert.Equal(["files", "same"], second.Marks.Keys.Order(StringComparer.Ordinal));
            Assert.Equal(When, second.Marks["same"].MarkedAt);
            Assert.Equal(ReviewMarks.Incorrect, state.Submissions[0].Marks["changed"].Mark);
        }

        [Theory]
        [InlineData("""["f1"]""", """["f1","f2"]""")]
        [InlineData("""["f1","f2"]""", """["f1"]""")]
        [InlineData("""["f1"]""", """["f2"]""")]
        public void ADocumentQuestion_WithAFileAddedRemovedOrReplaced_IsNotReviewed(string before, string after)
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, $$"""{"lease":{{before}}}"""),
                Mark(2, "lease", ReviewMarks.Verified, 1),
                Submission(3, ApplicationEventTypes.Resubmitted, $$"""{"lease":{{after}}}"""),
            ]));

            Assert.Empty(state.Submissions[1].Marks);
        }

        [Fact]
        public void TwoResubmissions_CarryEachMarkForwardOnlyWhileItsAnswerStaysTheSame()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"a":"1","b":"1"}"""),
                Mark(2, "a", ReviewMarks.Verified, 1),
                Mark(3, "b", ReviewMarks.Verified, 1),
                Submission(4, ApplicationEventTypes.Resubmitted, """{"a":"1","b":"2"}"""),
                Mark(5, "b", ReviewMarks.Incorrect, 2),
                Submission(6, ApplicationEventTypes.Resubmitted, """{"a":"1","b":"2"}"""),
            ]));

            Assert.Equal(3, state.Submissions.Count);
            Assert.Equal(ReviewMarks.Verified, state.Submissions[2].Marks["a"].Mark);
            Assert.Equal(ReviewMarks.Incorrect, state.Submissions[2].Marks["b"].Mark);
            Assert.Equal(ReviewMarks.Verified, state.Submissions[1].Marks["a"].Mark);
            Assert.Equal(ReviewMarks.Verified, state.Submissions[0].Marks["b"].Mark);
        }

        [Fact]
        public void RemovingARow_ClearsMarksOnRowsThatMoved_EvenWhereAnAnswerMatches()
        {
            // Child 1 (Ann) is removed: Ben moves to row 0. Both children were in school.
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"count":2,"children":[{"name":"Ann","school":"yes"},{"name":"Ben","school":"yes"}]}"""),
                Mark(2, "children[0].school", ReviewMarks.Verified, 1),
                Mark(3, "children[0].name", ReviewMarks.Verified, 1),
                Mark(4, "children[1].name", ReviewMarks.Verified, 1),
                Submission(5, ApplicationEventTypes.Resubmitted, """{"count":1,"children":[{"name":"Ben","school":"yes"}]}"""),
            ]));

            Assert.Empty(state.Submissions[1].Marks);
        }

        [Fact]
        public void AddingARow_KeepsMarksOnRowsThatAreWhollyUnchanged()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"children":[{"name":"Ann","school":"yes"}]}"""),
                Mark(2, "children[0].name", ReviewMarks.Verified, 1),
                Submission(3, ApplicationEventTypes.Resubmitted, """{"children":[{"name":"Ann","school":"yes"},{"name":"Ben"}]}"""),
            ]));

            Assert.Equal(ReviewMarks.Verified, state.Submissions[1].Marks["children[0].name"].Mark);
        }

        [Theory]
        [InlineData("""[{"name":"Cy","school":"yes"},{"name":"Ben","school":"yes"}]""", new[] { "children[1].name", "children[1].school" })]
        [InlineData("""[{"name":"Ben","school":"yes"},{"name":"Ann","school":"yes"}]""", new string[0])]
        [InlineData("""[{"name":"Ann","school":"no"},{"name":"Ben","school":"yes"}]""", new[] { "children[1].name", "children[1].school" })]
        [InlineData("""[{"name":"Ann","school":"yes"},{"name":"Ben","school":"yes"},{"name":"Cy"}]""", new[] { "children[0].name", "children[0].school", "children[1].name", "children[1].school" })]
        public void ARepeatedAnswer_KeepsItsMarkOnlyWhenItsWholeRowIsUnchangedAtTheSamePosition(string rows, string[] kept)
        {
            // Replaced, reordered, corrected in row 0, and a row added at the end.
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"other":"x","children":[{"name":"Ann","school":"yes"},{"name":"Ben","school":"yes"}]}"""),
                Mark(2, "children[0].name", ReviewMarks.Verified, 1),
                Mark(3, "children[0].school", ReviewMarks.Verified, 1),
                Mark(4, "children[1].name", ReviewMarks.Verified, 1),
                Mark(5, "children[1].school", ReviewMarks.Verified, 1),
                Mark(6, "other", ReviewMarks.Verified, 1),
                Submission(7, ApplicationEventTypes.Resubmitted, $$"""{"other":"x","children":{{rows}}}"""),
            ]));

            Assert.Equal([.. kept, "other"], state.Submissions[1].Marks.Keys.Order(StringComparer.Ordinal));
        }

        [Fact]
        public void RemovingAMiddleRow_KeepsOnlyTheRowsBeforeIt()
        {
            ApplicationState state = ApplicationProjection.Fold(new(
            [
                Submitted(1, """{"children":[{"name":"Ann"},{"name":"Ben"},{"name":"Cy"}]}"""),
                Mark(2, "children[0].name", ReviewMarks.Verified, 1),
                Mark(3, "children[1].name", ReviewMarks.Verified, 1),
                Mark(4, "children[2].name", ReviewMarks.Verified, 1),
                Submission(5, ApplicationEventTypes.Resubmitted, """{"children":[{"name":"Ann"},{"name":"Cy"}]}"""),
            ]));

            Assert.Equal(["children[0].name"], state.Submissions[1].Marks.Keys);
        }

        private static StoredEvent Mark(int version, string key, string? mark, int submission, string actor = "worker:MWORKER", DateTimeOffset? at = null)
        {
            var payload = new AnswerMarkedPayload { Key = key, Mark = mark, Submission = submission };
            return new StoredEvent(version, ApplicationEventTypes.AnswerMarked, payload.ToEvent().Payload, actor, at ?? When);
        }

        private static StoredEvent Note(int version, string text)
        {
            return new StoredEvent(version, ApplicationEventTypes.NoteAdded, new NotePayload { Text = text }.ToEvent().Payload, "worker:MWORKER", When);
        }

        private static StoredEvent Ada(int version)
        {
            return Submitted(version, """{"firstName":"Ada","lastName":"Lovelace"}""");
        }

        private static StoredEvent Submitted(int version, string answersJson)
        {
            return Submission(version, ApplicationEventTypes.Submitted, answersJson);
        }

        private static StoredEvent Submission(int version, string type, string answersJson)
        {
            var payload = new SubmittedPayload
            {
                FormSpecVersion = 3,
                Answers = JsonDocument.Parse(answersJson).RootElement,
            };
            return new StoredEvent(version, type, payload.ToEvent(type).Payload, "applicant:mock-alice", When);
        }
    }
}
