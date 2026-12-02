namespace Myss.Data.Platform
{
    using System;
    using System.Data.Common;
    using Microsoft.EntityFrameworkCore;
    using System.Threading;
    using System.Threading.Tasks;

    /// <summary>
    /// <see cref="IAuditLog"/> over the platform schema. Each record is saved
    /// straight away, so it never rides along with another change tracked by
    /// the same context; given a transaction, it is saved inside it.
    /// </summary>
    public class AuditLog : IAuditLog
    {
        private readonly PlatformDbContext _dbContext;
        private readonly ICorrelationIdAccessor _correlationIdAccessor;
        private readonly TimeProvider _timeProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="AuditLog"/> class.
        /// </summary>
        /// <param name="dbContext">Injected platform context.</param>
        /// <param name="correlationIdAccessor">Injected correlation id accessor.</param>
        /// <param name="timeProvider">Injected time provider.</param>
        public AuditLog(
            PlatformDbContext dbContext,
            ICorrelationIdAccessor correlationIdAccessor,
            TimeProvider timeProvider)
        {
            _dbContext = dbContext;
            _correlationIdAccessor = correlationIdAccessor;
            _timeProvider = timeProvider;
        }

        /// <inheritdoc/>
        public async Task RecordAsync(
            string actorIdir,
            string action,
            Guid? applicationId,
            Guid? attachmentId,
            CancellationToken cancellationToken,
            DbTransaction? transaction = null)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(actorIdir);
            ArgumentException.ThrowIfNullOrWhiteSpace(action);

            var record = new AuditRecord
            {
                Id = Guid.NewGuid(),
                OccurredAt = _timeProvider.GetUtcNow(),
                ActorIdir = actorIdir,
                Action = action,
                ApplicationId = applicationId,
                AttachmentId = attachmentId,
                RequestId = _correlationIdAccessor.CorrelationId,
            };
            if (transaction is not null)
            {
                // Join the caller's transaction: its connection (the same
                // database, another schema's context) and its transaction, so
                // the record commits with the action or not at all. The
                // connection stays the caller's to close.
                _dbContext.Database.SetDbConnection(transaction.Connection, contextOwnsConnection: false);
                await _dbContext.Database.UseTransactionAsync(transaction, cancellationToken);
            }

            _dbContext.AuditRecords.Add(record);
            try
            {
                await _dbContext.SaveChangesAsync(cancellationToken);
            }
            finally
            {
                if (transaction is not null)
                {
                    await _dbContext.Database.UseTransactionAsync(null, CancellationToken.None);
                }

                // Saved or not, the record is not this context's to keep
                // tracking: a retry by the caller writes a fresh one.
                _dbContext.Entry(record).State = EntityState.Detached;
            }
        }
    }
}
