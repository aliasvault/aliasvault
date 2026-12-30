using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class ClearUserKeyCertifications : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Certifications made before 0.34.0 do not sign the username, so clients reject them and a key rotation stops on them.
            migrationBuilder.Sql("""DELETE FROM "UserKeyCertifications";""");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // The deleted certifications cannot be restored; users verify each other again.
        }
    }
}
