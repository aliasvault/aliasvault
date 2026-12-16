using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class AddPasskeyUnlockMethods : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_UserUnlockMethods_UserId_Type_Label",
                table: "UserUnlockMethods");

            migrationBuilder.DropColumn(
                name: "Label",
                table: "UserUnlockMethodsHistory");

            migrationBuilder.DropColumn(
                name: "Label",
                table: "UserUnlockMethods");

            migrationBuilder.AddColumn<string>(
                name: "EncryptedName",
                table: "UserUnlockMethods",
                type: "character varying(512)",
                maxLength: 512,
                nullable: true);

            migrationBuilder.AddColumn<byte[]>(
                name: "ExternalId",
                table: "UserUnlockMethods",
                type: "bytea",
                maxLength: 1023,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_UserUnlockMethods_UserId_Type",
                table: "UserUnlockMethods",
                columns: new[] { "UserId", "Type" });

            migrationBuilder.CreateIndex(
                name: "UX_UserUnlockMethods_ExternalId",
                table: "UserUnlockMethods",
                column: "ExternalId",
                unique: true,
                filter: "\"ExternalId\" IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UX_UserUnlockMethods_UserId_Password",
                table: "UserUnlockMethods",
                column: "UserId",
                unique: true,
                filter: "\"Type\" = 'password'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_UserUnlockMethods_UserId_Type",
                table: "UserUnlockMethods");

            migrationBuilder.DropIndex(
                name: "UX_UserUnlockMethods_ExternalId",
                table: "UserUnlockMethods");

            migrationBuilder.DropIndex(
                name: "UX_UserUnlockMethods_UserId_Password",
                table: "UserUnlockMethods");

            migrationBuilder.DropColumn(
                name: "EncryptedName",
                table: "UserUnlockMethods");

            migrationBuilder.DropColumn(
                name: "ExternalId",
                table: "UserUnlockMethods");

            migrationBuilder.AddColumn<string>(
                name: "Label",
                table: "UserUnlockMethodsHistory",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "Label",
                table: "UserUnlockMethods",
                type: "character varying(100)",
                maxLength: 100,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "UX_UserUnlockMethods_UserId_Type_Label",
                table: "UserUnlockMethods",
                columns: new[] { "UserId", "Type", "Label" },
                unique: true);
        }
    }
}
