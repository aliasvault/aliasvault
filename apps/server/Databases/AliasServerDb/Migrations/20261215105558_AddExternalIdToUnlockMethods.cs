using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class AddExternalIdToUnlockMethods : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<byte[]>(
                name: "ExternalId",
                table: "UserUnlockMethods",
                type: "bytea",
                maxLength: 1023,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "UX_UserUnlockMethods_ExternalId",
                table: "UserUnlockMethods",
                column: "ExternalId",
                unique: true,
                filter: "\"ExternalId\" IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_UserUnlockMethods_ExternalId",
                table: "UserUnlockMethods");

            migrationBuilder.DropColumn(
                name: "ExternalId",
                table: "UserUnlockMethods");
        }
    }
}
