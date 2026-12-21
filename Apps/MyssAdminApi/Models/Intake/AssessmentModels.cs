namespace Myss.AdminApi.Intake
{
    using System;
    using System.Collections.Generic;

    /// <summary>Who did something: the applicant, a named worker, or the system.</summary>
    public class AssessmentActorModel
    {
        /// <summary>An applicant actor.</summary>
        public const string Applicant = "APPLICANT";

        /// <summary>A worker actor.</summary>
        public const string Worker = "WORKER";

        /// <summary>The system.</summary>
        public const string System = "SYSTEM";

        /// <summary>Gets or sets APPLICANT, WORKER or SYSTEM.</summary>
        public required string Kind { get; set; }

        /// <summary>Gets or sets the worker's IDIR; null for any other kind.</summary>
        public string? Idir { get; set; }
    }

    /// <summary>How the applicant can be reached.</summary>
    public class AssessmentContactModel
    {
        /// <summary>Gets or sets the applicant's name.</summary>
        public string? Name { get; set; }

        /// <summary>Gets or sets PHONE or EMAIL; null when there is neither.</summary>
        public string? Method { get; set; }

        /// <summary>Gets or sets the phone number or email address.</summary>
        public string? Value { get; set; }
    }

    /// <summary>One submission of the application.</summary>
    public class AssessmentSubmissionModel
    {
        /// <summary>Gets or sets its number, from 1.</summary>
        public required int Number { get; set; }

        /// <summary>Gets or sets when it was submitted.</summary>
        public required DateTimeOffset SubmittedAt { get; set; }

        /// <summary>Gets or sets who submitted it.</summary>
        public required AssessmentActorModel SubmittedBy { get; set; }
    }

    /// <summary>A file submitted for a document question.</summary>
    public class AssessmentFileModel
    {
        /// <summary>Gets or sets the attachment id.</summary>
        public required string Id { get; set; }

        /// <summary>Gets or sets the file name; null when no record of the file remains.</summary>
        public string? FileName { get; set; }

        /// <summary>Gets or sets whether the file can still be opened.</summary>
        public required bool Available { get; set; }
    }

    /// <summary>One answer a worker reviews, with its mark.</summary>
    public class AssessmentItemModel
    {
        /// <summary>An answer to a question.</summary>
        public const string Answer = "ANSWER";

        /// <summary>The files submitted for a document question.</summary>
        public const string Documents = "DOCUMENTS";

        /// <summary>Gets or sets the answer's path, which a mark names.</summary>
        public required string Key { get; set; }

        /// <summary>Gets or sets the question's label, plain text.</summary>
        public required string Label { get; set; }

        /// <summary>Gets or sets which row of a repeated section it belongs to, such as "Child 2".</summary>
        public string? RowLabel { get; set; }

        /// <summary>Gets or sets ANSWER or DOCUMENTS.</summary>
        public required string Kind { get; set; }

        /// <summary>Gets or sets the answer as text; null when unanswered and for DOCUMENTS.</summary>
        public string? Value { get; set; }

        /// <summary>Gets or sets the submitted files, for DOCUMENTS.</summary>
        public required IReadOnlyList<AssessmentFileModel> Files { get; set; }

        /// <summary>Gets or sets the mark; null is Not reviewed.</summary>
        public string? Mark { get; set; }

        /// <summary>Gets or sets the IDIR of the worker who set the mark.</summary>
        public string? MarkedBy { get; set; }

        /// <summary>Gets or sets when the mark was set.</summary>
        public DateTimeOffset? MarkedAt { get; set; }
    }

    /// <summary>The answers of one eligibility category.</summary>
    public class AssessmentSectionModel
    {
        /// <summary>Gets or sets a stable id for the section.</summary>
        public required string Id { get; set; }

        /// <summary>Gets or sets the section's title.</summary>
        public required string Title { get; set; }

        /// <summary>Gets or sets the status worked out from the marks.</summary>
        public required string Status { get; set; }

        /// <summary>Gets or sets the answers, in form order.</summary>
        public required IReadOnlyList<AssessmentItemModel> Items { get; set; }
    }

    /// <summary>One changed answer between two submissions.</summary>
    public class AssessmentChangeModel
    {
        /// <summary>Gets or sets the question's label.</summary>
        public required string Label { get; set; }

        /// <summary>Gets or sets the row, for a repeated question.</summary>
        public string? RowLabel { get; set; }

        /// <summary>Gets or sets the earlier answer as text.</summary>
        public string? From { get; set; }

        /// <summary>Gets or sets the new answer as text.</summary>
        public string? To { get; set; }
    }

    /// <summary>One entry of Latest Updates.</summary>
    public class AssessmentUpdateModel
    {
        /// <summary>A history entry.</summary>
        public const string History = "HISTORY";

        /// <summary>A note.</summary>
        public const string Note = "NOTE";

        /// <summary>Documents were added.</summary>
        public const string DocumentsAdded = "DOCUMENTS_ADDED";

        /// <summary>The applicant changed answers.</summary>
        public const string AnswersChanged = "ANSWERS_CHANGED";

        /// <summary>Gets or sets HISTORY, NOTE, DOCUMENTS_ADDED or ANSWERS_CHANGED.</summary>
        public required string Kind { get; set; }

        /// <summary>Gets or sets who did it.</summary>
        public required AssessmentActorModel Actor { get; set; }

        /// <summary>Gets or sets when.</summary>
        public required DateTimeOffset OccurredAt { get; set; }

        /// <summary>Gets or sets the history code, for HISTORY.</summary>
        public string? Code { get; set; }

        /// <summary>Gets or sets the note's text, for NOTE.</summary>
        public string? Text { get; set; }

        /// <summary>Gets or sets how many documents, for DOCUMENTS_ADDED.</summary>
        public int? DocumentCount { get; set; }

        /// <summary>Gets or sets the changed answers, for ANSWERS_CHANGED.</summary>
        public required IReadOnlyList<AssessmentChangeModel> Changes { get; set; }
    }

    /// <summary>Everything the assessment workspace shows for one submission of an application.</summary>
    public class AssessmentWorkspaceModel
    {
        /// <summary>Gets or sets the application id.</summary>
        public required Guid Id { get; set; }

        /// <summary>Gets or sets the reference number.</summary>
        public required string ReferenceNumber { get; set; }

        /// <summary>Gets or sets the status code.</summary>
        public required string Status { get; set; }

        /// <summary>Gets or sets the stream version, for the pick-up and note calls.</summary>
        public required int StreamVersion { get; set; }

        /// <summary>Gets or sets the assignee's IDIR.</summary>
        public string? Assignee { get; set; }

        /// <summary>Gets or sets whether the caller is the assignee.</summary>
        public required bool AssignedToMe { get; set; }

        /// <summary>Gets or sets whether the caller can pick the application up.</summary>
        public required bool CanPickUp { get; set; }

        /// <summary>Gets or sets whether the caller can mark answers on the submission shown.</summary>
        public required bool CanMark { get; set; }

        /// <summary>Gets or sets whether the caller can add a note.</summary>
        public required bool CanAddNote { get; set; }

        /// <summary>Gets or sets how the applicant can be reached.</summary>
        public required AssessmentContactModel Contact { get; set; }

        /// <summary>Gets or sets when the latest submission was made.</summary>
        public required DateTimeOffset SubmittedAt { get; set; }

        /// <summary>Gets or sets who made the latest submission.</summary>
        public required AssessmentActorModel SubmittedBy { get; set; }

        /// <summary>Gets or sets when the newest update happened.</summary>
        public required DateTimeOffset UpdatedAt { get; set; }

        /// <summary>Gets or sets every submission, oldest first.</summary>
        public required IReadOnlyList<AssessmentSubmissionModel> Submissions { get; set; }

        /// <summary>Gets or sets the number of the submission shown.</summary>
        public required int Submission { get; set; }

        /// <summary>Gets or sets whether the submission shown is the latest.</summary>
        public required bool IsLatest { get; set; }

        /// <summary>Gets or sets the sections, in navigator order.</summary>
        public required IReadOnlyList<AssessmentSectionModel> Sections { get; set; }

        /// <summary>Gets or sets the notes, newest first.</summary>
        public required IReadOnlyList<ReviewNoteModel> Notes { get; set; }

        /// <summary>Gets or sets Latest Updates, newest first.</summary>
        public required IReadOnlyList<AssessmentUpdateModel> Updates { get; set; }
    }

    /// <summary>A request to set or clear the mark on one answer.</summary>
    public class AssessmentMarkRequestModel
    {
        /// <summary>Gets or sets the answer's path.</summary>
        public string? Key { get; set; }

        /// <summary>Gets or sets VERIFIED, INCORRECT or MISSING_INFORMATION; null to clear.</summary>
        public string? Mark { get; set; }

        /// <summary>Gets or sets the number of the submission the worker is looking at.</summary>
        public int Submission { get; set; }
    }

    /// <summary>What a workspace read or a mark came to.</summary>
    public enum AssessmentOutcome
    {
        /// <summary>Done.</summary>
        Ok,

        /// <summary>No such application, or never submitted, or no such submission.</summary>
        NotFound,

        /// <summary>The content engine could not supply the form.</summary>
        SpecUnavailable,

        /// <summary>The key is not a question shown on the submission.</summary>
        UnknownKey,

        /// <summary>Assigned to another worker.</summary>
        AssignedToAnother,

        /// <summary>Not under review by the caller.</summary>
        NotAllowed,

        /// <summary>The applicant has resubmitted since.</summary>
        Superseded,

        /// <summary>Other writes kept landing first.</summary>
        Conflict,
    }

    /// <summary>The outcome of a workspace read or a mark, with the workspace on success.</summary>
    /// <param name="Outcome">The outcome.</param>
    /// <param name="Workspace">The workspace, on success.</param>
    /// <param name="Assignee">The assignee, when assigned to another.</param>
    public sealed record AssessmentResult(AssessmentOutcome Outcome, AssessmentWorkspaceModel? Workspace = null, string? Assignee = null);
}
