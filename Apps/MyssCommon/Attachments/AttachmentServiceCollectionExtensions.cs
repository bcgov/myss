namespace Myss.Common.Attachments
{
    using Microsoft.Extensions.Configuration;
    using Microsoft.Extensions.DependencyInjection;

    /// <summary>
    /// Registers the upload pipeline the same way in both APIs.
    /// </summary>
    public static class AttachmentServiceCollectionExtensions
    {
        /// <summary>
        /// Adds the acceptance rules (<c>Attachments</c>), the clamd settings
        /// (<c>ClamAv</c>), the ClamAV scanner and <see cref="IAttachmentPipeline"/>.
        /// The caller registers the <c>AttachmentsDbContext</c> and the
        /// <c>IFileStorageProvider</c>, because the two APIs fail differently
        /// when those are not configured.
        /// </summary>
        /// <param name="services">The service collection.</param>
        /// <param name="configuration">The app configuration.</param>
        /// <returns>The service collection, for chaining.</returns>
        public static IServiceCollection AddAttachmentPipeline(
            this IServiceCollection services,
            IConfiguration configuration)
        {
            services.Configure<AttachmentsConfig>(configuration.GetSection("Attachments"));
            services.Configure<ClamAvConfig>(configuration.GetSection("ClamAv"));
            services.AddSingleton<IVirusScanProvider, ClamAvScanProvider>();
            services.AddScoped<IAttachmentPipeline, AttachmentPipeline>();
            return services;
        }
    }
}
