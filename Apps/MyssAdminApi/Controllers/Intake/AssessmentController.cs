namespace Myss.AdminApi.Intake
{
    using System;
    using System.Threading;
    using System.Threading.Tasks;
    using Asp.Versioning;
    using Microsoft.AspNetCore.Authorization;
    using Microsoft.AspNetCore.Http;
    using Microsoft.AspNetCore.Mvc;
    using Microsoft.AspNetCore.Routing;
    using Myss.AdminApi.Configuration;
    using Myss.Common.Models;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.FormSpec;

    /// <summary>
    /// The worker assessment workspace: one submission of an application,
    /// its answers grouped by eligibility category with their marks, and the
    /// marks themselves. Staff only, with an IDIR identity. Only the assignee
    /// of an application Under Review may mark, and only on its latest submission.
    /// </summary>
    [ApiVersion("1.0")]
    [Route("v{version:apiVersion}/intake/review/applications")]
    [ApiController]
    [Authorize(Policy = MyssPolicies.WorkerWithIdir)]
    public class AssessmentController : ControllerBase
    {
        private readonly IAssessmentService _assessmentService;

        /// <summary>Initializes a new instance of the <see cref="AssessmentController"/> class.</summary>
        /// <param name="assessmentService">Injected assessment service.</param>
        public AssessmentController(IAssessmentService assessmentService)
        {
            _assessmentService = assessmentService;
        }

        /// <summary>
        /// Returns the workspace for one submission of a submitted application.
        /// </summary>
        /// <param name="id">The application identifier.</param>
        /// <param name="submission">The submission number, from 1; the latest when left out.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpGet("{id:guid}/workspace")]
        [Produces("application/json")]
        [EndpointName("GetAssessmentWorkspace")]
        [ProducesResponseType(typeof(BaseResponseModel<AssessmentWorkspaceModel>), StatusCodes.Status200OK)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
        public async Task<ActionResult<BaseResponseModel<AssessmentWorkspaceModel>>> GetWorkspace(
            Guid id,
            [FromQuery] int? submission,
            CancellationToken cancellationToken)
        {
            return Map(await _assessmentService.GetAsync(id, submission, cancellationToken));
        }

        /// <summary>
        /// Sets or clears the mark on one answer of the latest submission.
        /// Sending the mark it already has changes nothing.
        /// </summary>
        /// <param name="id">The application identifier.</param>
        /// <param name="request">The answer's key, the mark (null to clear) and the submission the worker sees.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        [HttpPost("{id:guid}/marks")]
        [Produces("application/json")]
        [EndpointName("MarkAssessmentAnswer")]
        [ProducesResponseType(typeof(BaseResponseModel<AssessmentWorkspaceModel>), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ValidationProblemDetails), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(StatusCodes.Status404NotFound)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status409Conflict)]
        [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status502BadGateway)]
        public async Task<ActionResult<BaseResponseModel<AssessmentWorkspaceModel>>> Mark(
            Guid id,
            [FromBody] AssessmentMarkRequestModel request,
            CancellationToken cancellationToken)
        {
            ArgumentNullException.ThrowIfNull(request);
            if (string.IsNullOrWhiteSpace(request.Key))
            {
                ModelState.AddModelError(nameof(request.Key), "Name the answer to mark.");
            }

            if (request.Mark is not null && !ReviewMarks.IsKnown(request.Mark))
            {
                ModelState.AddModelError(nameof(request.Mark), "Not a known mark.");
            }

            if (!ModelState.IsValid)
            {
                return ValidationProblem(ModelState);
            }

            return Map(await _assessmentService.MarkAsync(id, request.Key!, request.Mark, request.Submission, cancellationToken));
        }

        private ActionResult<BaseResponseModel<AssessmentWorkspaceModel>> Map(AssessmentResult result)
        {
            switch (result.Outcome)
            {
                case AssessmentOutcome.Ok:
                    return new BaseResponseModel<AssessmentWorkspaceModel>
                    {
                        Payload = result.Workspace!,
                        DatetimeRequested = DateTime.Now,
                    };

                case AssessmentOutcome.NotFound:
                    return NotFound();

                case AssessmentOutcome.SpecUnavailable:
                    return Problem(
                        statusCode: StatusCodes.Status502BadGateway,
                        title: "Content engine unavailable",
                        detail: "The content engine could not supply the form this application was made on.");

                case AssessmentOutcome.UnknownKey:
                    ModelState.AddModelError("key", "That is not a question shown on this submission.");
                    return ValidationProblem(ModelState);

                case AssessmentOutcome.AssignedToAnother:
                    return Keyworded(
                        IntakeKeywords.AssignedToAnother,
                        "This application is assigned to another worker.",
                        $"It is under review by {result.Assignee}. Only they can mark its answers.");

                case AssessmentOutcome.NotAllowed:
                    return Keyworded(
                        IntakeKeywords.ReviewNotAllowed,
                        "Answers cannot be marked right now.",
                        "Answers can be marked only while the application is under review by you.");

                case AssessmentOutcome.Superseded:
                    return Keyworded(
                        IntakeKeywords.SubmissionSuperseded,
                        "The applicant has submitted again.",
                        "Reload to review the latest submission.");

                case AssessmentOutcome.Conflict:
                    return Keyworded(
                        PlatformKeywords.EventStoreConflict,
                        "This application is being changed.",
                        "Try again.");

                default:
                    throw new InvalidOperationException($"Unmapped assessment outcome {result.Outcome}.");
            }
        }

        private ObjectResult Keyworded(string keyword, string title, string detail)
        {
            ObjectResult problem = Problem(statusCode: StatusCodes.Status409Conflict, title: title, detail: detail);
            ((ProblemDetails)problem.Value!).Extensions["keyword"] = keyword;
            return problem;
        }
    }
}
