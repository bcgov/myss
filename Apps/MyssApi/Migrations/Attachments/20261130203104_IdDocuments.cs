using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Myss.Api.Migrations.Attachments
{
    /// <inheritdoc />
    public partial class IdDocuments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "id_person",
                schema: "attachments",
                table: "attachments",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "id_slot",
                schema: "attachments",
                table: "attachments",
                type: "character varying(32)",
                maxLength: 32,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "id_type",
                schema: "attachments",
                table: "attachments",
                type: "character varying(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "superseded_by_id",
                schema: "attachments",
                table: "attachments",
                type: "uuid",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "uploaded_by_idir",
                schema: "attachments",
                table: "attachments",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "ux_attachments_current_id_document",
                schema: "attachments",
                table: "attachments",
                columns: new[] { "submission_id", "id_person", "id_slot" },
                unique: true,
                filter: "status = 'Released' AND id_slot IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "ux_attachments_current_id_document",
                schema: "attachments",
                table: "attachments");

            migrationBuilder.DropColumn(
                name: "id_person",
                schema: "attachments",
                table: "attachments");

            migrationBuilder.DropColumn(
                name: "id_slot",
                schema: "attachments",
                table: "attachments");

            migrationBuilder.DropColumn(
                name: "id_type",
                schema: "attachments",
                table: "attachments");

            migrationBuilder.DropColumn(
                name: "superseded_by_id",
                schema: "attachments",
                table: "attachments");

            migrationBuilder.DropColumn(
                name: "uploaded_by_idir",
                schema: "attachments",
                table: "attachments");
        }
    }
}
