namespace Myss.Data.Platform
{
    using Microsoft.EntityFrameworkCore;

    /// <summary>
    /// EF Core context for the platform package. Owns the "platform" schema
    /// only (handbook Part 7.1): the shared event log and the audit table.
    /// Domains never use this context directly; they go through
    /// <see cref="IEventStore"/> and <see cref="IAuditLog"/>.
    /// </summary>
    public class PlatformDbContext : DbContext
    {
        /// <summary>
        /// Initializes a new instance of the <see cref="PlatformDbContext"/> class.
        /// </summary>
        /// <param name="options">Injected context options.</param>
        public PlatformDbContext(DbContextOptions<PlatformDbContext> options)
            : base(options)
        {
        }

        /// <summary>
        /// Gets the event log.
        /// </summary>
        public DbSet<EventRow> Events => Set<EventRow>();

        /// <summary>
        /// Gets the audit table.
        /// </summary>
        public DbSet<AuditRecord> AuditRecords => Set<AuditRecord>();

        /// <inheritdoc/>
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            modelBuilder.HasDefaultSchema("platform");

            var evt = modelBuilder.Entity<EventRow>();
            evt.ToTable("event");
            evt.HasKey(e => new { e.StreamId, e.Version });
            evt.Property(e => e.StreamId).HasColumnName("stream_id");
            evt.Property(e => e.Version).HasColumnName("version");
            evt.Property(e => e.Type).HasColumnName("type").HasMaxLength(64).IsRequired();
            evt.Property(e => e.Payload).HasColumnName("payload").HasColumnType("jsonb").IsRequired();
            evt.Property(e => e.Actor).HasColumnName("actor").HasMaxLength(255).IsRequired();
            evt.Property(e => e.OccurredAt).HasColumnName("occurred_at");
            evt.Property(e => e.RequestId).HasColumnName("request_id").HasMaxLength(128);

            var audit = modelBuilder.Entity<AuditRecord>();
            audit.ToTable("audit");
            audit.HasKey(a => a.Id);
            audit.Property(a => a.Id).HasColumnName("id");
            audit.Property(a => a.OccurredAt).HasColumnName("occurred_at");
            audit.Property(a => a.ActorIdir).HasColumnName("actor_idir").HasMaxLength(255).IsRequired();
            audit.Property(a => a.Action).HasColumnName("action").HasMaxLength(64).IsRequired();
            audit.Property(a => a.ApplicationId).HasColumnName("application_id");
            audit.Property(a => a.AttachmentId).HasColumnName("attachment_id");
            audit.Property(a => a.RequestId).HasColumnName("request_id").HasMaxLength(128);
            audit.HasIndex(a => a.ApplicationId);
            audit.HasIndex(a => a.AttachmentId);
        }
    }
}
