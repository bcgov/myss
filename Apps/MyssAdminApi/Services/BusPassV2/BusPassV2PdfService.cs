namespace Myss.AdminApi.BusPassV2
{
    using System;
    using System.Collections.Generic;
    using System.Threading;
    using System.Threading.Tasks;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Logging;
    using Myss.AdminApi.Providers;
    using Myss.Common.BusPassV2;
    using Myss.Data;

    /// <summary>
    /// Renders Bus Pass V2 submissions into the V2 template through CDOGS. Only
    /// submissions stored for <see cref="BusPassV2Form.FormSpecId"/> are rendered.
    /// </summary>
    public class BusPassV2PdfService : IBusPassV2PdfService
    {
        private readonly ILogger<BusPassV2PdfService> _logger;
        private readonly FormsDbContext _dbContext;
        private readonly IPdfProvider _pdfProvider;
        private readonly ITemplateProvider _templateProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="BusPassV2PdfService"/> class.
        /// </summary>
        /// <param name="logger">Injected logger.</param>
        /// <param name="dbContext">Injected forms db context.</param>
        /// <param name="pdfProvider">Injected PDF renderer.</param>
        /// <param name="templateProvider">Injected template provider.</param>
        public BusPassV2PdfService(
            ILogger<BusPassV2PdfService> logger,
            FormsDbContext dbContext,
            IPdfProvider pdfProvider,
            ITemplateProvider templateProvider)
        {
            _logger = logger;
            _dbContext = dbContext;
            _pdfProvider = pdfProvider;
            _templateProvider = templateProvider;
        }

        /// <inheritdoc/>
        public async Task<byte[]?> GetPdfAsync(Guid id, CancellationToken cancellationToken)
        {
            FormSubmission? submission = await _dbContext.FormSubmissions
                .AsNoTracking()
                .FirstOrDefaultAsync(s => s.Id == id && s.FormSpecId == BusPassV2Form.FormSpecId, cancellationToken);
            if (submission is null)
            {
                return null;
            }

            byte[] template = await _templateProvider.GetTemplateAsync(BusPassV2PdfFieldMap.TemplateName, cancellationToken);
            Dictionary<string, object?> data = BusPassV2PdfDataBuilder.Build(submission.Answers.RootElement);
            byte[] pdf = await _pdfProvider.GenerateFromOdtAsync(template, data, cancellationToken);

            _logger.LogInformation(
                "Generated bus pass V2 PDF for submission {SubmissionId} ({Bytes} bytes)",
                id,
                pdf.Length);

            return pdf;
        }
    }
}
