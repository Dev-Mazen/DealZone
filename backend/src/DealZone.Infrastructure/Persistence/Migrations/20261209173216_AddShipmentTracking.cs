using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddShipmentTracking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DriverName",
                table: "Shipments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "DriverPhone",
                table: "Shipments",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Eta",
                table: "Shipments",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "EtaAlertSentAtUtc",
                table: "Shipments",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExternalTrackingNumber",
                table: "Shipments",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "LastLat",
                table: "Shipments",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "LastLng",
                table: "Shipments",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "LastUpdateAt",
                table: "Shipments",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LiveLocationUrl",
                table: "Shipments",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ProviderCode",
                table: "Shipments",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Source",
                table: "Shipments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "TrackingStatus",
                table: "Shipments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "VehiclePlate",
                table: "Shipments",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ShipmentEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ShipmentId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Status = table.Column<int>(type: "int", nullable: false),
                    Timestamp = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    PhotoUrl = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    PhotoContentType = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    Lat = table.Column<double>(type: "float", nullable: true),
                    Lng = table.Column<double>(type: "float", nullable: true),
                    Origin = table.Column<int>(type: "int", nullable: false),
                    ActorUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RawPayload = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ExternalEventId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ShipmentEvents", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ShipmentEvents_Shipments_ShipmentId",
                        column: x => x.ShipmentId,
                        principalTable: "Shipments",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Shipments_ProviderCode_ExternalTrackingNumber",
                table: "Shipments",
                columns: new[] { "ProviderCode", "ExternalTrackingNumber" });

            migrationBuilder.CreateIndex(
                name: "IX_Shipments_TrackingStatus",
                table: "Shipments",
                column: "TrackingStatus");

            migrationBuilder.CreateIndex(
                name: "IX_ShipmentEvents_ShipmentId_ExternalEventId",
                table: "ShipmentEvents",
                columns: new[] { "ShipmentId", "ExternalEventId" },
                unique: true,
                filter: "[ExternalEventId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ShipmentEvents_ShipmentId_Timestamp",
                table: "ShipmentEvents",
                columns: new[] { "ShipmentId", "Timestamp" });

            // Old status (ShipmentStatus) -> normalized TrackingStatus. Old columns and data stay untouched.
            // 0 Pending, 1 Assigned -> Preparing(0); 2 PickedUp, 3 InTransit -> InTransit(2); 4 OutForDelivery -> 1;
            // 5 Delivered -> 4; 6 Failed -> 5; 7 Cancelled (no clear counterpart) -> Legacy(99).
            migrationBuilder.SqlDeferred(@"
UPDATE [Shipments] SET
    [TrackingStatus] = CASE [Status]
        WHEN 0 THEN 0 WHEN 1 THEN 0
        WHEN 2 THEN 2 WHEN 3 THEN 2
        WHEN 4 THEN 1
        WHEN 5 THEN 4
        WHEN 6 THEN 5
        ELSE 99 END,
    [LastUpdateAt] = COALESCE([LastModifiedAtUtc], [CreatedAtUtc]),
    [Eta] = [EstimatedDeliveryDateUtc]
WHERE [TrackingStatus] = 0;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ShipmentEvents");

            migrationBuilder.DropIndex(
                name: "IX_Shipments_ProviderCode_ExternalTrackingNumber",
                table: "Shipments");

            migrationBuilder.DropIndex(
                name: "IX_Shipments_TrackingStatus",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "DriverName",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "DriverPhone",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "Eta",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "EtaAlertSentAtUtc",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "ExternalTrackingNumber",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "LastLat",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "LastLng",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "LastUpdateAt",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "LiveLocationUrl",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "ProviderCode",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "Source",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "TrackingStatus",
                table: "Shipments");

            migrationBuilder.DropColumn(
                name: "VehiclePlate",
                table: "Shipments");
        }
    }
}
