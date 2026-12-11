using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddGovernorates : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DeliveryGovernorateCode",
                table: "Rfqs",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "GovernorateCode",
                table: "Companies",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Governorates",
                columns: table => new
                {
                    Code = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    NameAr = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    NameEn = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    CountryCode = table.Column<string>(type: "nvarchar(2)", maxLength: 2, nullable: false, defaultValue: "EG"),
                    IsActive = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    SortOrder = table.Column<int>(type: "int", nullable: false),
                    Aliases = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Governorates", x => x.Code);
                });

            migrationBuilder.InsertData(
                table: "Governorates",
                columns: new[] { "Code", "Aliases", "CountryCode", "IsActive", "NameAr", "NameEn", "SortOrder" },
                values: new object[,]
                {
                    { "alexandria", null, "EG", true, "الإسكندرية", "Alexandria", 30 },
                    { "assiut", "Asyut", "EG", true, "أسيوط", "Assiut", 160 },
                    { "aswan", null, "EG", true, "أسوان", "Aswan", 150 },
                    { "beheira", null, "EG", true, "البحيرة", "Beheira", 60 },
                    { "beni_suef", null, "EG", true, "بني سويف", "Beni Suef", 170 },
                    { "cairo", null, "EG", true, "القاهرة", "Cairo", 10 },
                    { "dakahlia", null, "EG", true, "الدقهلية", "Dakahlia", 40 },
                    { "damietta", null, "EG", true, "دمياط", "Damietta", 190 },
                    { "faiyum", "Fayoum|Fayum", "EG", true, "الفيوم", "Faiyum", 70 },
                    { "gharbia", null, "EG", true, "الغربية", "Gharbia", 80 },
                    { "giza", null, "EG", true, "الجيزة", "Giza", 20 },
                    { "ismailia", null, "EG", true, "الإسماعيلية", "Ismailia", 90 },
                    { "kafr_el_sheikh", "Kafr el-Sheikh", "EG", true, "كفر الشيخ", "Kafr El Sheikh", 220 },
                    { "luxor", null, "EG", true, "الأقصر", "Luxor", 240 },
                    { "matrouh", "Matruh", "EG", true, "مطروح", "Matrouh", 230 },
                    { "menofia", "Monufia|Menoufia", "EG", true, "المنوفية", "Menofia", 100 },
                    { "minya", null, "EG", true, "المنيا", "Minya", 110 },
                    { "new_valley", null, "EG", true, "الوادي الجديد", "New Valley", 130 },
                    { "north_sinai", null, "EG", true, "شمال سيناء", "North Sinai", 260 },
                    { "port_said", null, "EG", true, "بورسعيد", "Port Said", 180 },
                    { "qaliubiya", "Qalyubia", "EG", true, "القليوبية", "Qaliubiya", 120 },
                    { "qena", null, "EG", true, "قنا", "Qena", 250 },
                    { "red_sea", null, "EG", true, "البحر الأحمر", "Red Sea", 50 },
                    { "sharqia", null, "EG", true, "الشرقية", "Sharqia", 200 },
                    { "sohag", null, "EG", true, "سوهاج", "Sohag", 270 },
                    { "south_sinai", null, "EG", true, "جنوب سيناء", "South Sinai", 210 },
                    { "suez", null, "EG", true, "السويس", "Suez", 140 }
                });

            migrationBuilder.CreateIndex(
                name: "IX_Rfqs_DeliveryGovernorateCode",
                table: "Rfqs",
                column: "DeliveryGovernorateCode");

            migrationBuilder.CreateIndex(
                name: "IX_Companies_GovernorateCode",
                table: "Companies",
                column: "GovernorateCode");

            migrationBuilder.CreateIndex(
                name: "IX_Governorates_CountryCode_IsActive_SortOrder",
                table: "Governorates",
                columns: new[] { "CountryCode", "IsActive", "SortOrder" });

            migrationBuilder.AddForeignKey(
                name: "FK_Companies_Governorates_GovernorateCode",
                table: "Companies",
                column: "GovernorateCode",
                principalTable: "Governorates",
                principalColumn: "Code",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_Rfqs_Governorates_DeliveryGovernorateCode",
                table: "Rfqs",
                column: "DeliveryGovernorateCode",
                principalTable: "Governorates",
                principalColumn: "Code",
                onDelete: ReferentialAction.Restrict);

            // Map the old free-text values to the new codes. The text columns are kept unchanged.
            // Same matching as GovernorateMatcher: code / English / Arabic / old spellings, ignoring case,
            // spaces, dashes and hamza/taa-marbuta/alef-maqsura variants. Unmatched values stay NULL (never guessed).
            migrationBuilder.SqlDeferred(MapSql("Companies", "Governorate", "GovernorateCode"));
            migrationBuilder.SqlDeferred(MapSql("Rfqs", "DeliveryGovernorate", "DeliveryGovernorateCode"));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Companies_Governorates_GovernorateCode",
                table: "Companies");

            migrationBuilder.DropForeignKey(
                name: "FK_Rfqs_Governorates_DeliveryGovernorateCode",
                table: "Rfqs");

            migrationBuilder.DropTable(
                name: "Governorates");

            migrationBuilder.DropIndex(
                name: "IX_Rfqs_DeliveryGovernorateCode",
                table: "Rfqs");

            migrationBuilder.DropIndex(
                name: "IX_Companies_GovernorateCode",
                table: "Companies");

            migrationBuilder.DropColumn(
                name: "DeliveryGovernorateCode",
                table: "Rfqs");

            migrationBuilder.DropColumn(
                name: "GovernorateCode",
                table: "Companies");
        }

        private static string Norm(string expr)
        {
            var e = $"LOWER({expr})";
            foreach (var (from, to) in new[] { ("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ة", "ه"), ("ى", "ي"), (" ", ""), ("-", ""), ("_", ""), ("''", ""), (".", "") })
                e = $"REPLACE({e}, N'{from}', N'{to}')";
            return e;
        }

        private static string MapSql(string table, string source, string target) => $@"
;WITH names AS (
    SELECT g.Code, n.value AS Name
    FROM Governorates g
    CROSS APPLY STRING_SPLIT(g.Code + N'|' + g.NameEn + N'|' + g.NameAr + ISNULL(N'|' + g.Aliases, N''), N'|') n
)
UPDATE t SET t.[{target}] = m.Code
FROM [{table}] t
CROSS APPLY (SELECT TOP 1 names.Code FROM names WHERE {Norm("names.Name")} = {Norm($"t.[{source}]")} ORDER BY names.Code) m
WHERE t.[{target}] IS NULL AND t.[{source}] IS NOT NULL AND t.[{source}] <> N'';";
    }
}
