namespace Myss.Api
{
    using Myss.Common.Storage;
    using Myss.Common.Attachments;
    using Myss.Data.Attachments;
    using System;
    using Microsoft.AspNetCore.Authentication;
    using Microsoft.AspNetCore.Builder;
    using Microsoft.AspNetCore.Hosting;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.Configuration;
    using Microsoft.Extensions.DependencyInjection;
    using Microsoft.Extensions.DependencyInjection.Extensions;
    using Microsoft.Extensions.Logging;
    using Microsoft.FeatureManagement;
    using Myss.Api.Configuration;
    using Myss.Api.BusPassV2;
    using Myss.Api.Configuration.Models;
    using Myss.Api.Data;
    using Myss.Api.Intake;
    using Myss.Api.Providers;
    using Myss.Api.Services;
    using Myss.Data;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.Common.Auth;
    using Myss.Common.Content;
    using Myss.Common.Hosting;

    /// <summary>
    /// Configures the application during startup.
    /// </summary>
    public class Startup
    {
        private const string FormsDbConnection = "FormsDb";

        private readonly StartupConfiguration startupConfig;

        /// <summary>
        /// Initializes a new instance of the <see cref="Startup"/> class.
        /// </summary>
        /// <param name="env">The injected Environment provider.</param>
        /// <param name="configuration">The injected configuration provider.</param>
        public Startup(IWebHostEnvironment env, IConfiguration configuration)
        {
            this.startupConfig = new StartupConfiguration(configuration, env);
        }

        /// <summary>
        /// This method gets called by the runtime. Use this method to add services to the container.
        /// </summary>
        /// <param name="services">The injected services provider.</param>
        public void ConfigureServices(IServiceCollection services)
        {
            this.startupConfig.ConfigureForwardHeaders(services);
            this.startupConfig.ConfigureHttpServices(services);
            this.startupConfig.ConfigureSwaggerServices(services);
            this.startupConfig.ConfigureTracing(services);

            // Authentication is the Option 1 / Option 2 swap point; the policies and the
            // typed caller below are permanent and unaffected by that choice.
            this.startupConfig.ConfigureAuthentication(services);
            services.AddMyssAuthorization();

            // Effective roles are computed in one place (RoleCalculator, ADR-0007): the
            // shared standard realm cannot know MySS account state, so a citizen IDP grants
            // CLIENT here rather than via per-user CSS role assignment. Runs after every
            // scheme, mock auth included (a pass-through for persona principals).
            services.AddSingleton<IClaimsTransformation, RoleCalculationClaimsTransformation>();
            services.AddTransient<ICurrentUserAccessor, CurrentUserAccessor>();

            // Configure the demo services
            services.AddTransient<IDemoService, DemoService>();
            services.AddSingleton<IDemoProvider, DemoProvider>();

            // Configure the forms module (POC: spec proxy + versioned submissions).
            // Protected behind authentication (see FormsController [Authorize]).
            // The forms, platform and intake contexts are the shared model in
            // MyssData; their migrations live here (see MyssMigrations).
            services.AddDbContext<FormsDbContext>(options =>
                options.UseNpgsql(
                    this.startupConfig.Configuration.GetConnectionString(FormsDbConnection),
                    npgsql => MyssMigrations.Configure(npgsql, historySchema: null)));
            // The shared Strapi readers (MyssCommon) read with this API's
            // read-only token.
            services.AddSingleton(StrapiReadOptions.FromConfiguration(
                this.startupConfig.Configuration, "Strapi:ApiToken"));
            services.AddHttpClient<IFormSpecProvider, StrapiFormSpecProvider>();
            services.AddScoped<IFormsService, FormsService>();
            services.AddScoped<IAccountCreationService, AccountCreationService>();
            services.AddScoped<IUserProfileService, UserProfileService>();

            // Account Info. The case details are placeholders until
            // ICM and MIS PORTALSERVICES are connected; swap the provider then.
            services.AddScoped<IAccountService, AccountService>();
            services.AddSingleton<ICaseAccountProvider, PlaceholderCaseAccountProvider>();
            services.AddSingleton<IContactMatchProvider, HardcodedContactMatchProvider>();

            // The PIN (MYSS-258): set at registration, changed on Account Info.
            // Only its salted hash is stored. The lockout is bound below.
            services.AddSingleton<IPinHasher, PinHasher>();

            // Eligibility Estimator: the browser computes the estimate;
            // MyssApi serves the Form.io spec and the rate table anonymously (see
            // EligibilityEstimatorController). The rate provider reads Strapi and
            // falls back to the compiled table; the result is cached so the
            // public endpoint does not hit Strapi on every request.
            services.AddMemoryCache();
            // The admin form and rates editors live in MyssAdminApi, which holds the
            // write-scoped Strapi token; this API only ever reads.
            services.AddHttpClient<EligibilityRateTableReader>(
                client => client.Timeout = TimeSpan.FromSeconds(5));
            services.AddTransient<IEligibilityRateProvider, StrapiEligibilityRateProvider>();

            // The error message catalogue: the wording a refused submission carries,
            // published in Strapi and overlaid on the compiled defaults. Same
            // read-only token, cache and short timeout as the rate table's read
            // client above, so a Strapi outage costs a refused submission its
            // authored wording and nothing more.
            services.AddHttpClient<IErrorMessageProvider, StrapiErrorMessageProvider>(
                client => client.Timeout = TimeSpan.FromSeconds(5));

            // The texts of form messages, such as a form's confirmation, with the same
            // read-only token, cache and short timeout.
            services.AddHttpClient<FormMessageReader>(
                client => client.Timeout = TimeSpan.FromSeconds(5));
            services.AddTransient<IFormMessageProvider, StrapiFormMessageProvider>();

            // Configure the attachments module: validate -> quarantined row ->
            // ClamAV scan -> object store -> release. The pipeline itself is in
            // MyssCommon, shared with MyssAdminApi's ID document uploads. Protected behind
            // authentication (see AttachmentsController [Authorize]).
            IConfiguration configuration = this.startupConfig.Configuration;
            services.AddAttachmentPipeline(configuration);
            services.Configure<ObjectStorageConfig>(configuration.GetSection("ObjectStorage"));
            services.AddDbContext<AttachmentsDbContext>(options =>
                options.UseNpgsql(
                    configuration.GetConnectionString("AttachmentsDb")
                        ?? configuration.GetConnectionString(FormsDbConnection),
                    npgsql => MyssMigrations.Configure(npgsql, "attachments")));

            // No storage config, no startup — same fail-closed idea as the
            // mock-auth gate. Silently accepting files we can't store would be
            // worse than crashing.
            ObjectStorageConfig objectStorage = new();
            configuration.GetSection("ObjectStorage").Bind(objectStorage);
            if (!objectStorage.IsConfigured)
            {
                throw new InvalidOperationException(
                    "ObjectStorage is not configured (ServiceUrl, Bucket, AccessKey and SecretKey are all required). "
                    + "Locally: `docker compose up -d minio minio-init` and run with the Development settings. "
                    + "Deployed: set Myss_ObjectStorage__ServiceUrl/Bucket/AccessKey/SecretKey from the secret.");
            }

            services.AddSingleton<IFileStorageProvider, S3FileStorageProvider>();
            services.AddScoped<IAttachmentsService, AttachmentsService>();

            // The platform package: the shared event log every event-sourced
            // domain appends to (ADR-0001). Its own schema and history table,
            // on the same database; domains reach it only through IEventStore.
            services.AddDbContext<PlatformDbContext>(options =>
                options.UseNpgsql(
                    configuration.GetConnectionString("PlatformDb")
                        ?? configuration.GetConnectionString(FormsDbConnection),
                    npgsql => MyssMigrations.Configure(npgsql, "platform")));
            services.AddScoped<IEventStore, EventStore>();

            // Application Intake, applicant slice: the citizen's own Income
            // Assistance applications. The intake schema holds the working
            // copy; state is a fold over the platform log. Protected behind the
            // Client policy (see IntakeApplicationsController).
            services.AddDbContext<IntakeDbContext>(options =>
                options.UseNpgsql(
                    configuration.GetConnectionString("IntakeDb")
                        ?? configuration.GetConnectionString(FormsDbConnection),
                    npgsql => MyssMigrations.Configure(npgsql, "intake")));
            services.AddScoped<IIntakeService, IntakeService>();

            // The worker side of intake (review, decisions, promotion) and the
            // staff reads of stored submissions are served by MyssAdminApi over
            // the same schemas (MyssData). This API owns those schemas' migrations.

            // Bus pass hand-off to ICM. MyssApi never calls Siebel: everything
            // ICM-bound goes to the IcmApi middleware over REST, which owns the
            // ICM credentials and the Siebel translation, so nothing Siebel-shaped
            // enters this codebase. This side owns the resilience envelope on the
            // named client: retry, circuit breaker and timeouts, written once here
            // rather than per caller.
            services.Configure<IcmApiConfig>(configuration.GetSection("IcmApi"));
            IcmApiConfig icmApi = new();
            configuration.GetSection("IcmApi").Bind(icmApi);
            if (!icmApi.IsConfigured)
            {
                // Same fail-closed idea as ObjectStorage above: only the
                // non-secret base URL is required to boot; the service
                // credentials are checked at the first call.
                throw new InvalidOperationException(
                    "IcmApi is not configured (BaseUrl is required). "
                    + "Locally: appsettings.Development.json points at a local middleware. "
                    + "Deployed: set Myss_IcmApi__BaseUrl to the in-cluster icm-api Service.");
            }

            // The credentials this API presents when it calls another service as
            // itself, today the middleware: its own Keycloak client, distinct from
            // the web client whose citizen tokens it accepts, so they live under
            // Oidc:ServiceAccount rather than anything middleware-specific. Checked
            // at the first call, not at startup, so a checkout without secrets still
            // boots for tests.
            services.AddOptions<OidcServiceAccountConfig>()
                .Configure(options => OidcServiceAccountConfig.Bind(configuration, options));

            services.TryAddSingleton(TimeProvider.System);

            // One correlation id per request, stamped on the dispatch log and
            // forwarded to the middleware as X-Request-ID, so one citizen action
            // can be followed from this API's logs into the middleware's and ICM's.
            // Singleton over IHttpContextAccessor, which is async-local, so the
            // client factory's handler chain sees the current request too.
            services.AddHttpContextAccessor();
            services.TryAddSingleton<ICorrelationIdAccessor, CorrelationIdAccessor>();
            services.AddTransient<CorrelationIdForwardingHandler>();
            services.AddHttpClient(IcmApiBusPassSubmissionProvider.HttpClientName, client =>
                {
                    // A trailing slash so the relative route appends instead
                    // of replacing the last path segment.
                    client.BaseAddress = new Uri(icmApi.BaseUrl!.AbsoluteUri.TrimEnd('/') + "/");

                    // The resilience handler owns the attempt and total
                    // timeouts; the client's own must sit above them or it
                    // fires first and hides the real cause.
                    client.Timeout = TimeSpan.FromSeconds(icmApi.TimeoutSeconds * (IcmApiResilience.MaxRetryAttempts + 1))
                        + IcmApiResilience.TotalTimeoutMargin
                        + TimeSpan.FromSeconds(5);
                })
                .AddHttpMessageHandler<CorrelationIdForwardingHandler>()
                .AddStandardResilienceHandler(options => IcmApiResilience.Configure(options, icmApi));
            services.AddSingleton<IBusPassSubmissionProvider, IcmApiBusPassSubmissionProvider>();
            services.AddScoped<IBusPassSubmissionService, BusPassSubmissionService>();
            services.AddScoped<IBusPassV2SubmissionService, BusPassV2SubmissionService>();
            services.AddScoped<IBusPassV2DocumentStore, BusPassV2DocumentStore>();

            // The submit route is anonymous and every accepted call files a service
            // request in ICM, so it is throttled per client address (see
            // BusPassRateLimit; UseHttp adds UseRateLimiter when asked, below).
            BusPassRateLimitConfig rateLimit = new();
            configuration.GetSection("BusPass:SubmitRateLimit").Bind(rateLimit);
            BusPassRateLimit.Validate(rateLimit);
            services.AddRateLimiter(options => BusPassRateLimit.Configure(options, rateLimit));

            // Wrong current PINs lock Change PIN for a while (MYSS-258); counted per
            // account in the database, not by the rate limiter, which is per instance.
            PinLockoutConfig pinLockout = new();
            configuration.GetSection("Account:PinLockout").Bind(pinLockout);
            PinLockoutConfig.Validate(pinLockout);
            services.AddSingleton(pinLockout);

            // Forgotten PIN (MYSS-36): a single-use link emailed through BC Gov
            // Notify. The link lifetime is validated here; the Notify key and the
            // link's base URL are checked at the first request, as the service
            // account's credentials are, so a checkout without secrets still boots.
            PinResetConfig pinReset = new();
            configuration.GetSection("Account:PinReset").Bind(pinReset);
            PinResetConfig.Validate(pinReset);
            services.AddSingleton(pinReset);
            services.Configure<NotifyConfig>(configuration.GetSection(NotifyConfig.SectionName));
            NotifyConfig notify = new();
            configuration.GetSection(NotifyConfig.SectionName).Bind(notify);
            services.AddHttpClient<IEmailProvider, NotifyEmailProvider>(
                client => client.Timeout = TimeSpan.FromSeconds(notify.TimeoutSeconds));
            services.AddScoped<IPinResetService, PinResetService>();

            // Email verification (MYSS-305): the registration address and any
            // change on Account Info are proven by an emailed link, sent the same
            // way and pointing at the same webclient URL as the PIN reset's.
            EmailVerificationConfig emailVerification = new();
            configuration.GetSection("Account:EmailVerification").Bind(emailVerification);
            EmailVerificationConfig.Validate(emailVerification);
            services.AddSingleton(emailVerification);
            services.AddScoped<IEmailVerificationService, EmailVerificationService>();

            // Registration's email proofs (MYSS-295) are useless once older than a
            // link's lifetime; this deletes them, so an abandoned registration does
            // not keep an address (PII inventory retention).
            services.AddHostedService<RegistrationEmailPurge>();

            // Feature flags (handbook §2.7). A flag that is not set is off.
            services.AddFeatureManagement(configuration.GetSection(FeatureFlags.SectionName));

            // CORS services are required by the inline UseCors policy in
            // StartupConfiguration.UseHttp, which is driven by the AllowOrigins config.
            services.AddCors();
        }

        /// <summary>
        /// This method gets called by the runtime. Use this method to configure the HTTP request pipeline.
        /// </summary>
        /// <param name="app">The application builder.</param>
        public void Configure(IApplicationBuilder app)
        {
            this.startupConfig.UseForwardHeaders(app);
            this.startupConfig.UseHttp(app, useRateLimiter: true);
            this.startupConfig.UseResponseCaching(app);
            this.startupConfig.UseEnrichTracing(app);
            this.startupConfig.UseRest(app);
            this.startupConfig.UseSwagger(app);
        }
    }
}
