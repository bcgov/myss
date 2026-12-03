namespace Myss.AdminApi.BusPassV2
{
    using System;
    using System.Threading;
    using System.Threading.Tasks;

    /// <summary>The staff PDF of a stored Bus Pass V2 submission.</summary>
    public interface IBusPassV2PdfService
    {
        /// <summary>Renders the PDF of a Bus Pass V2 submission.</summary>
        /// <param name="id">The submission id.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>The PDF, or null when no V2 submission has that id.</returns>
        Task<byte[]?> GetPdfAsync(Guid id, CancellationToken cancellationToken);
    }
}
