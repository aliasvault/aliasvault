using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace AliasServerDb.Migrations
{
    /// <inheritdoc />
    public partial class AddSmsPhoneNumbers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PhoneNumbers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Number = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    Provider = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    ProviderNumberId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    State = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false),
                    VaultManifestId = table.Column<Guid>(type: "uuid", nullable: true),
                    AssignedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PhoneNumbers", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PhoneNumbers_VaultManifests_VaultManifestId",
                        column: x => x.VaultManifestId,
                        principalTable: "VaultManifests",
                        principalColumn: "ManifestId",
                        onDelete: ReferentialAction.SetNull);
                });

            migrationBuilder.CreateTable(
                name: "SmsMessages",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    PhoneNumberId = table.Column<Guid>(type: "uuid", nullable: false),
                    From = table.Column<string>(type: "text", nullable: false),
                    Body = table.Column<string>(type: "text", nullable: false),
                    Provider = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false),
                    ProviderMessageId = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    DateSystem = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SmsMessages", x => x.Id);
                    table.ForeignKey(
                        name: "FK_SmsMessages_PhoneNumbers_PhoneNumberId",
                        column: x => x.PhoneNumberId,
                        principalTable: "PhoneNumbers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "SmsDecryptionKeys",
                columns: table => new
                {
                    SmsMessageId = table.Column<int>(type: "integer", nullable: false),
                    VaultManifestDeliveryKeyId = table.Column<Guid>(type: "uuid", nullable: false),
                    EncryptedSymmetricKey = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SmsDecryptionKeys", x => new { x.SmsMessageId, x.VaultManifestDeliveryKeyId });
                    table.ForeignKey(
                        name: "FK_SmsDecryptionKeys_SmsMessages_SmsMessageId",
                        column: x => x.SmsMessageId,
                        principalTable: "SmsMessages",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_SmsDecryptionKeys_VaultManifestDeliveryKeys_DeliveryKeyId",
                        column: x => x.VaultManifestDeliveryKeyId,
                        principalTable: "VaultManifestDeliveryKeys",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PhoneNumbers_Number",
                table: "PhoneNumbers",
                column: "Number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PhoneNumbers_VaultManifestId",
                table: "PhoneNumbers",
                column: "VaultManifestId");

            migrationBuilder.CreateIndex(
                name: "IX_SmsDecryptionKeys_VaultManifestDeliveryKeyId_SmsMessageId",
                table: "SmsDecryptionKeys",
                columns: new[] { "VaultManifestDeliveryKeyId", "SmsMessageId" });

            migrationBuilder.CreateIndex(
                name: "IX_SmsMessages_DateSystem",
                table: "SmsMessages",
                column: "DateSystem");

            migrationBuilder.CreateIndex(
                name: "IX_SmsMessages_PhoneNumberId_DateSystem",
                table: "SmsMessages",
                columns: new[] { "PhoneNumberId", "DateSystem" });

            migrationBuilder.CreateIndex(
                name: "IX_SmsMessages_Provider_ProviderMessageId",
                table: "SmsMessages",
                columns: new[] { "Provider", "ProviderMessageId" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SmsDecryptionKeys");

            migrationBuilder.DropTable(
                name: "SmsMessages");

            migrationBuilder.DropTable(
                name: "PhoneNumbers");
        }
    }
}
