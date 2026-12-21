extern alias citizen;

namespace Myss.AdminApi.Tests.TestSupport
{
    using Myss.Common.Attachments;
    using System.Net;
    using System.Net.Http.Json;
    using System.Text.Json;
    using Microsoft.AspNetCore.Mvc.Testing;
    using Microsoft.EntityFrameworkCore;
    using Microsoft.Extensions.DependencyInjection;
    using Microsoft.Extensions.DependencyInjection.Extensions;
    using Myss.AdminApi.Configuration;
    using Myss.AdminApi.Providers;
    using Myss.AdminApi.Tests.TestDoubles;
    using Myss.Common.Storage;
    using Myss.Data;
    using Myss.Data.Attachments;
    using Myss.Data.Intake;
    using Myss.Data.Platform;
    using Myss.Common.Auth;
    using Myss.Common.Content;
    using CitizenErrorMessageProvider = citizen::Myss.Api.Providers.IErrorMessageProvider;
    using CitizenStartup = citizen::Myss.Api.Startup;
    using CitizenVirusScanProvider = Myss.Common.Attachments.IVirusScanProvider;

    /// <summary>
    /// The two services a file passes through, over one in-memory copy of the
    /// shared schemas: MyssApi, where a citizen creates and submits an
    /// application, and this API, where a worker reviews it. The three contexts
    /// the slice touches (forms for the profile, platform for the log, intake for
    /// the row) are the same stores in both hosts, as the two share one database
    /// when deployed. Requests are routed by path: the worker routes to this API,
    /// everything else to MyssApi. Every persona in <c>registered</c> gets a
    /// citizen profile row.
    /// </summary>
    public sealed class CitizenAndStaffTestHost : IDisposable
    {
        private readonly WebApplicationFactory<CitizenStartup> _citizenFactory;
        private readonly WebApplicationFactory<Startup> _staffFactory;
        private readonly HttpClient _citizen;
        private readonly HttpClient _staff;
        private readonly InMemoryFileStorageProvider _storage;

        /// <summary>Initializes a new instance of the <see cref="CitizenAndStaffTestHost"/> class.</summary>
        /// <param name="staffFactory">The shared host factory for this API.</param>
        /// <param name="provider">The fake spec provider both services read specs through.</param>
        /// <param name="registered">Personas that get a profile row.</param>
        /// <param name="mockAuth">Whether mock auth is on; off makes every call anonymous.</param>
        /// <param name="promotion">The promotion step, when a test needs other than the placeholder's success.</param>
        /// <param name="staffScanner">The virus scanner this API's uploads see; every file scans clean when null.</param>
        /// <param name="auditLog">The audit log this API writes to, when a test needs other than the real one.</param>
        /// <param name="eventStore">Wraps this API's event store, when a test needs to step into its writes.</param>
        /// <param name="logs">Receives every log entry this API writes through ILogger, when a test reads them.</param>
        public CitizenAndStaffTestHost(
            WebApplicationFactory<Startup> staffFactory,
            FakeFormSpecProvider provider,
            IReadOnlyList<string> registered,
            bool mockAuth,
            IApplicationPromotionProvider? promotion = null,
            CitizenVirusScanProvider? staffScanner = null,
            IAuditLog? auditLog = null,
            Func<IEventStore, IEventStore>? eventStore = null,
            Microsoft.Extensions.Logging.ILoggerProvider? logs = null)
        {
            string dbName = Guid.NewGuid().ToString();
            ServiceProvider efProvider = new ServiceCollection()
                .AddEntityFrameworkInMemoryDatabase()
                .BuildServiceProvider();
            DbContextOptions<FormsDbContext> forms = new DbContextOptionsBuilder<FormsDbContext>()
                .UseInMemoryDatabase(dbName + "-forms")
                .UseInternalServiceProvider(efProvider)
                .Options;
            DbContextOptions<PlatformDbContext> platform = new DbContextOptionsBuilder<PlatformDbContext>()
                .UseInMemoryDatabase(dbName + "-platform")
                .UseInternalServiceProvider(efProvider)
                .Options;
            DbContextOptions<IntakeDbContext> intake = new DbContextOptionsBuilder<IntakeDbContext>()
                .UseInMemoryDatabase(dbName + "-intake")
                .UseInternalServiceProvider(efProvider)
                .Options;
            DbContextOptions<AttachmentsDbContext> attachments = new DbContextOptionsBuilder<AttachmentsDbContext>()
                .UseInMemoryDatabase(dbName + "-attachments")
                .UseInternalServiceProvider(efProvider)
                .Options;
            var storage = new InMemoryFileStorageProvider();
            _storage = storage;

            using (var db = new InMemoryFormsDbContext(forms))
            {
                foreach (string persona in registered)
                {
                    db.MyssUserProfiles.Add(new MyssUserProfile
                    {
                        Id = Guid.NewGuid(),
                        Subject = MockAuthenticationHandler.Personas[persona].Subject,
                        FirstName = persona,
                        LastName = "Tester",
                        DateOfBirth = new DateOnly(1990, 1, 1),
                        Email = $"{persona}@example.com",
                        Sin = "050082833",
                        CreatedAt = DateTimeOffset.UtcNow,
                        UpdatedAt = DateTimeOffset.UtcNow,
                    });
                }

                db.SaveChanges();
            }

            string enabled = mockAuth ? "true" : "false";

            void SharedStores(IServiceCollection services)
            {
                services.RemoveAll<DbContextOptions<FormsDbContext>>();
                services.RemoveAll<FormsDbContext>();
                services.AddScoped<FormsDbContext>(_ => new InMemoryFormsDbContext(forms));

                services.RemoveAll<DbContextOptions<PlatformDbContext>>();
                services.RemoveAll<PlatformDbContext>();
                services.AddScoped<PlatformDbContext>(_ => new InMemoryPlatformDbContext(platform));

                services.RemoveAll<DbContextOptions<IntakeDbContext>>();
                services.RemoveAll<IntakeDbContext>();
                services.AddScoped<IntakeDbContext>(_ => new InMemoryIntakeDbContext(intake));

                services.RemoveAll<DbContextOptions<AttachmentsDbContext>>();
                services.RemoveAll<AttachmentsDbContext>();
                services.AddScoped<AttachmentsDbContext>(_ => new AttachmentsDbContext(attachments));
                services.RemoveAll<IFileStorageProvider>();
                services.AddSingleton<IFileStorageProvider>(storage);
            }

            _citizenFactory = new WebApplicationFactory<CitizenStartup>().WithWebHostBuilder(builder =>
            {
                builder.UseMockAuthSettings(allowMockAuth: enabled, environmentName: "test", mockAuth: enabled);
                builder.ConfigureServices(services =>
                {
                    SharedStores(services);

                    // Both APIs read specs through the shared IFormSpecProvider
                    // (MyssCommon): one fake, so both see one content engine.
                    services.RemoveAll<IFormSpecProvider>();
                    services.AddSingleton<IFormSpecProvider>(provider);

                    // The compiled defaults, so a refused save or submit never
                    // reaches for a content engine that is not running here.
                    services.RemoveAll<CitizenErrorMessageProvider>();
                    services.AddSingleton<CitizenErrorMessageProvider>(new CompiledErrorMessages());

                    // Every upload scans clean; the scan rules have their own tests in MyssApi.
                    services.RemoveAll<CitizenVirusScanProvider>();
                    services.AddSingleton<CitizenVirusScanProvider>(new CleanScan());
                });
            });

            _staffFactory = staffFactory.WithWebHostBuilder(builder =>
            {
                builder.UseMockAuthSettings(allowMockAuth: enabled, environmentName: "test", mockAuth: enabled);
                builder.ConfigureServices(services =>
                {
                    SharedStores(services);

                    services.RemoveAll<IFormSpecProvider>();
                    services.AddSingleton<IFormSpecProvider>(provider);

                    if (promotion is not null)
                    {
                        services.RemoveAll<IApplicationPromotionProvider>();
                        services.AddSingleton(promotion);
                    }

                    // ID document uploads run the shared pipeline: never a real clamd here.
                    services.RemoveAll<CitizenVirusScanProvider>();
                    services.AddSingleton(staffScanner ?? new CleanScan());

                    if (logs is not null)
                    {
                        services.RemoveAll<Microsoft.Extensions.Logging.ILoggerFactory>();
                        services.AddSingleton<Microsoft.Extensions.Logging.ILoggerFactory>(new Microsoft.Extensions.Logging.LoggerFactory([logs]));
                    }

                    if (eventStore is not null)
                    {
                        services.RemoveAll<IEventStore>();
                        services.AddScoped<IEventStore>(sp => eventStore(ActivatorUtilities.CreateInstance<EventStore>(sp)));
                    }

                    if (auditLog is not null)
                    {
                        services.RemoveAll<IAuditLog>();
                        services.AddSingleton(auditLog);
                    }
                });
            });

            _citizen = _citizenFactory.CreateClient();
            _staff = _staffFactory.CreateClient();
        }

        /// <summary>
        /// Sends a request as a persona (null for anonymous) to a relative API path:
        /// the worker routes to this API, every other route to MyssApi.
        /// </summary>
        public Task<HttpResponseMessage> Send(string? persona, HttpMethod method, string relativePath, HttpContent? content = null)
        {
            var request = new HttpRequestMessage(method, relativePath) { Content = content };
            if (persona is not null)
            {
                request.Headers.Add(MockAuthenticationHandler.PersonaHeader, persona);
            }

            bool staffRoute = relativePath.StartsWith("/v1/intake/review/", StringComparison.Ordinal)
                || relativePath.StartsWith("/v1/intake/worker-override/", StringComparison.Ordinal)
                || relativePath.StartsWith("/v1/support/", StringComparison.Ordinal);
            return (staffRoute ? _staff : _citizen).SendAsync(request);
        }

        /// <summary>Creates an application as a citizen persona; asserts 201 and returns its id.</summary>
        public async Task<Guid> Create(string persona)
        {
            using HttpResponseMessage response = await Send(persona, HttpMethod.Post, "/v1/intake/applications");
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            using JsonDocument body = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
            return body.RootElement.GetProperty("payload").GetProperty("id").GetGuid();
        }

        /// <summary>Submits an application as a citizen persona; asserts 200.</summary>
        public async Task Submit(string persona, Guid id, int version, object answers)
        {
            using HttpResponseMessage response = await Send(
                persona,
                HttpMethod.Post,
                $"/v1/intake/applications/{id}/submit",
                JsonContent.Create(new { version, answers }));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }

        /// <summary>The event types on a stream, oldest first.</summary>
        public async Task<IReadOnlyList<string>> EventTypes(Guid streamId)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<PlatformDbContext>()
                .Events.Where(e => e.StreamId == streamId)
                .OrderBy(e => e.Version)
                .Select(e => e.Type)
                .ToListAsync();
        }

        /// <summary>Adds profiles straight to the shared forms store.</summary>
        public async Task AddProfiles(params MyssUserProfile[] profiles)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            FormsDbContext db = scope.ServiceProvider.GetRequiredService<FormsDbContext>();
            db.MyssUserProfiles.AddRange(profiles);
            await db.SaveChangesAsync();
        }

        /// <summary>A configuration value as this API sees it.</summary>
        public string? StaffSetting(string key) =>
            _staffFactory.Services.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>()[key];

        /// <summary>Every profile in the shared forms store, with its phone numbers.</summary>
        public async Task<IReadOnlyList<MyssUserProfile>> Profiles()
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<FormsDbContext>()
                .MyssUserProfiles.Include(p => p.Phones)
                .AsNoTracking()
                .ToListAsync();
        }

        /// <summary>Adds an empty draft on version 1 of a form straight to the intake store.</summary>
        public async Task<Guid> InsertApplication(string ownerSubject, string formSpecId, string channel)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            IntakeDbContext db = scope.ServiceProvider.GetRequiredService<IntakeDbContext>();
            DateTimeOffset now = DateTimeOffset.UtcNow;
            var row = new ApplicationAnswers
            {
                Id = Guid.NewGuid(),
                OwnerSubject = ownerSubject,
                FormSpecId = formSpecId,
                Channel = channel,
                FormSpecVersion = 1,
                Answers = JsonDocument.Parse("{}"),
                Version = 1,
                CreatedAt = now,
                UpdatedAt = now,
            };
            db.Applications.Add(row);
            await db.SaveChangesAsync();
            return row.Id;
        }

        /// <summary>The channel an application row was stored with.</summary>
        public async Task<string> RowChannel(Guid id)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<IntakeDbContext>()
                .Applications.Where(a => a.Id == id).Select(a => a.Channel).SingleAsync();
        }

        /// <summary>
        /// Bumps an application row's version straight in the intake store, as a
        /// concurrent save by someone else would.
        /// </summary>
        public async Task BumpVersion(Guid id)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            IntakeDbContext db = scope.ServiceProvider.GetRequiredService<IntakeDbContext>();
            ApplicationAnswers row = await db.Applications.SingleAsync(a => a.Id == id);
            row.Version++;
            await db.SaveChangesAsync();
        }

        /// <summary>
        /// Adds a released attachment row straight to the shared store, linked
        /// to an application, as an upload that finished after the submit
        /// would have left it without the release-time check.
        /// </summary>
        public async Task<Guid> AddReleasedAttachment(Guid applicationId, string persona)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            AttachmentsDbContext db = scope.ServiceProvider.GetRequiredService<AttachmentsDbContext>();
            var attachment = new Attachment
            {
                Id = Guid.NewGuid(),
                OwnerSubject = MockAuthenticationHandler.Personas[persona].Subject,
                FileName = "late.pdf",
                ContentType = "application/pdf",
                SizeBytes = 8,
                StorageKey = "late",
                Status = AttachmentStatus.Released,
                SubmissionId = applicationId,
                UploadedAt = DateTimeOffset.UtcNow,
            };
            db.Attachments.Add(attachment);
            await db.SaveChangesAsync();
            return attachment.Id;
        }

        /// <summary>Appends events to a stream straight through this API's event store, as the given actor.</summary>
        public async Task AppendEvents(Guid streamId, string actor, params DomainEvent[] events)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            IEventStore store = scope.ServiceProvider.GetRequiredService<IEventStore>();
            EventStream stream = await store.LoadAsync(streamId, CancellationToken.None);
            await store.AppendAsync(streamId, stream.Version, events, actor, CancellationToken.None);
        }

        /// <summary>Adds an attachment row straight to the shared store.</summary>
        public async Task AddAttachment(Attachment attachment)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            AttachmentsDbContext db = scope.ServiceProvider.GetRequiredService<AttachmentsDbContext>();
            db.Attachments.Add(attachment);
            await db.SaveChangesAsync();
        }

        /// <summary>Changes an attachment row's status straight in the shared store, as a removed file would leave it.</summary>
        public async Task SetAttachmentStatus(Guid attachmentId, AttachmentStatus status)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            AttachmentsDbContext db = scope.ServiceProvider.GetRequiredService<AttachmentsDbContext>();
            Attachment attachment = await db.Attachments.SingleAsync(a => a.Id == attachmentId);
            attachment.Status = status;
            await db.SaveChangesAsync();
        }

        /// <summary>Every audit record, oldest first.</summary>
        public async Task<IReadOnlyList<AuditRecord>> AuditRecords()
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<PlatformDbContext>()
                .AuditRecords.AsNoTracking()
                .OrderBy(a => a.OccurredAt)
                .ToListAsync();
        }

        /// <summary>
        /// Every attachment row linked to an application (or every row at all,
        /// for null), whatever its status.
        /// </summary>
        public async Task<IReadOnlyList<Attachment>> AttachmentRows(Guid? applicationId)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<AttachmentsDbContext>()
                .Attachments.AsNoTracking()
                .Where(a => applicationId == null || a.SubmissionId == applicationId)
                .OrderBy(a => a.UploadedAt)
                .ToListAsync();
        }

        /// <summary>The keys of every object in the shared store.</summary>
        public IReadOnlyCollection<string> StoredKeys => _storage.Keys;

        /// <summary>Removes an object from the shared store, as a lost file would be.</summary>
        public Task LoseStoredObject(string key) => _storage.DeleteAsync(key, CancellationToken.None);

        /// <summary>The owner subject of an application row.</summary>
        public async Task<string> OwnerOf(Guid applicationId)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<IntakeDbContext>()
                .Applications.Where(a => a.Id == applicationId)
                .Select(a => a.OwnerSubject)
                .SingleAsync();
        }

        /// <summary>The number of events on a stream.</summary>
        public async Task<int> CountEvents(Guid streamId)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<PlatformDbContext>()
                .Events.CountAsync(e => e.StreamId == streamId);
        }

        /// <summary>The actor of the newest event on a stream.</summary>
        public async Task<string?> LastActor(Guid streamId)
        {
            using IServiceScope scope = _staffFactory.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<PlatformDbContext>()
                .Events.Where(e => e.StreamId == streamId)
                .OrderByDescending(e => e.Version)
                .Select(e => e.Actor)
                .FirstOrDefaultAsync();
        }

        /// <summary>Disposes both hosts.</summary>
        public void Dispose()
        {
            _citizen.Dispose();
            _staff.Dispose();
            _citizenFactory.Dispose();
            _staffFactory.Dispose();
        }

        private sealed class CleanScan : CitizenVirusScanProvider
        {
            public Task<Myss.Common.Attachments.VirusScanResult> ScanAsync(Stream content, CancellationToken cancellationToken) =>
                Task.FromResult(new Myss.Common.Attachments.VirusScanResult(IsClean: true));
        }

        private sealed class CompiledErrorMessages : CitizenErrorMessageProvider
        {
            public Task<IReadOnlyDictionary<string, string>> GetMessagesAsync(CancellationToken cancellationToken) =>
                Task.FromResult(citizen::Myss.Api.Data.ErrorMessageDefaults.Messages);
        }
    }
}
