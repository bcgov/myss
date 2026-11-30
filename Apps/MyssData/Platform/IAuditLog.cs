namespace Myss.Data.Platform
{
    using System;
    using System.Data.Common;
    using System.Threading;
    using System.Threading.Tasks;

    /// <summary>
    /// Writes audit records to the platform audit table. A write either lands
    /// or throws; callers write before the action takes effect, so a failed
    /// write stops the action (audit-or-abort, handbook Part 4.7).
    /// </summary>
    public interface IAuditLog
    {
        /// <summary>Records one action.</summary>
        /// <param name="actorIdir">The IDIR user name of the worker who acted.</param>
        /// <param name="action">The action, one of <see cref="AuditActions"/>.</param>
        /// <param name="applicationId">The application, when there is one.</param>
        /// <param name="attachmentId">The attachment, when there is one.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <param name="transaction">
        /// A transaction on the same database to write the record in, so it
        /// commits (or rolls back) with the action it records; null saves it
        /// on its own.
        /// </param>
        /// <returns>A task that completes when the record is saved.</returns>
        Task RecordAsync(
            string actorIdir,
            string action,
            Guid? applicationId,
            Guid? attachmentId,
            CancellationToken cancellationToken,
            DbTransaction? transaction = null);
    }
}
