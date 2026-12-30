using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class UniqueSigningKeyFingerprint : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                WITH ranked AS (
                    SELECT "Id", ROW_NUMBER() OVER (PARTITION BY "Fingerprint" ORDER BY "CreatedAt", "Id") AS rn
                    FROM "UserSigningKeys"
                    WHERE "Fingerprint" IS NOT NULL
                )
                UPDATE "UserSigningKeys" k
                SET "Fingerprint" = NULL
                FROM ranked r
                WHERE k."Id" = r."Id" AND r.rn > 1;
                """);

            migrationBuilder.DropIndex(
                name: "IX_UserSigningKeys_Fingerprint",
                table: "UserSigningKeys");

            migrationBuilder.CreateIndex(
                name: "UX_UserSigningKeys_Fingerprint",
                table: "UserSigningKeys",
                column: "Fingerprint",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_UserSigningKeys_Fingerprint",
                table: "UserSigningKeys");

            migrationBuilder.CreateIndex(
                name: "IX_UserSigningKeys_Fingerprint",
                table: "UserSigningKeys",
                column: "Fingerprint");
        }
    }
}
