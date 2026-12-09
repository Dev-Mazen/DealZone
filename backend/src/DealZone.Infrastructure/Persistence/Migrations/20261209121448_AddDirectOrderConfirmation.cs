using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DealZone.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddDirectOrderConfirmation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<decimal>(
                name: "ListedUnitPrice",
                table: "DirectPurchases",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SupplierResponseNote",
                table: "DirectPurchases",
                type: "nvarchar(300)",
                maxLength: 300,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "PriceUpdatedAtUtc",
                table: "CatalogProducts",
                type: "datetimeoffset",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ListedUnitPrice",
                table: "DirectPurchases");

            migrationBuilder.DropColumn(
                name: "SupplierResponseNote",
                table: "DirectPurchases");

            migrationBuilder.DropColumn(
                name: "PriceUpdatedAtUtc",
                table: "CatalogProducts");
        }
    }
}
