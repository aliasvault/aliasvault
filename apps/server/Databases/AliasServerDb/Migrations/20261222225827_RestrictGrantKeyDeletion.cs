using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class RestrictGrantKeyDeletion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_VaultManifestAccessKeys_UserGrantKeys_UserGrantKeyId",
                table: "VaultManifestAccessKeys");

            migrationBuilder.AddForeignKey(
                name: "FK_VaultManifestAccessKeys_UserGrantKeys_UserGrantKeyId",
                table: "VaultManifestAccessKeys",
                column: "UserGrantKeyId",
                principalTable: "UserGrantKeys",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_VaultManifestAccessKeys_UserGrantKeys_UserGrantKeyId",
                table: "VaultManifestAccessKeys");

            migrationBuilder.AddForeignKey(
                name: "FK_VaultManifestAccessKeys_UserGrantKeys_UserGrantKeyId",
                table: "VaultManifestAccessKeys",
                column: "UserGrantKeyId",
                principalTable: "UserGrantKeys",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }
    }
}
