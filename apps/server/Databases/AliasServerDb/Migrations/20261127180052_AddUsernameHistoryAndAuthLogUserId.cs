using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class AddUsernameHistoryAndAuthLogUserId : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "UserId",
                table: "AuthLogs",
                type: "character varying(255)",
                maxLength: 255,
                nullable: true);

            // Attribute existing rows to the account that held the username at the time; unknown-username failures stay null.
            migrationBuilder.Sql(@"
                UPDATE ""AuthLogs"" AS a
                SET ""UserId"" = u.""Id""
                FROM ""AliasVaultUsers"" AS u
                WHERE u.""NormalizedUserName"" = upper(a.""Username"")
                  AND a.""Timestamp"" >= u.""CreatedAt""
                  AND a.""FailureReason"" IS DISTINCT FROM 1;");

            migrationBuilder.CreateTable(
                name: "UsernameHistory",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UserId = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    OldUsername = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    NewUsername = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    ChangedByAdmin = table.Column<bool>(type: "boolean", nullable: false),
                    ChangedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_UsernameHistory", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AuthLogs_UserId",
                table: "AuthLogs",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_UsernameHistory_OldUsername",
                table: "UsernameHistory",
                column: "OldUsername");

            migrationBuilder.CreateIndex(
                name: "IX_UsernameHistory_UserId_ChangedAt",
                table: "UsernameHistory",
                columns: new[] { "UserId", "ChangedAt" });

            migrationBuilder.Sql(@"ANALYZE ""AuthLogs"";");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "UsernameHistory");

            migrationBuilder.DropIndex(
                name: "IX_AuthLogs_UserId",
                table: "AuthLogs");

            migrationBuilder.DropColumn(
                name: "UserId",
                table: "AuthLogs");
        }
    }
}
