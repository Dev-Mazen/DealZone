# Images that still need real photos (P2 A-01)

**Rules:**
- Real photos only, owned or licensed by DealZone. No images imported from the internet.
- Subjects: fabrics, yarns, workshops, and RFQ and quote cards (the brand imagery).
- No warehouses, containers, ports, polymer pellets, food, or any image with a place name or the DealZone logo printed on it.

**Format:** WebP, 1280px wide (about 70–150 KB). Add each one to `SITE_IMAGES` in `frontend/src/components/public/SiteImage.jsx` with its width and height. Until then, the brand placeholder shows.

## Removed (P2 A-01)

| File | Why |
|---|---|
| `industrial-2.jpeg` | "DealZone: Industrial Ecosystem, Giza, Egypt" printed on it (we are not a factory or warehouse) |
| `industrial-3.jpeg` | Same, plus logistics, distribution and R&D labels |
| `industrial-6.jpeg` | Trucks and warehouses network (we are not a shipping company) |
| `how-it-works-logistics.jpeg` | Warehouse with forklifts |
| `marketplace-categories.jpeg` | Polymer pellets (not one of our sectors) |
| `industrial-1.jpeg` | Warehouse / factory floor |
| `industrial-5.jpeg` | Warehouse shelving and metal ingots (judged: warehouse imagery) |
| `industrial-7.jpeg` | Was only used in the removed gallery strip |

## AI-generated placeholders in use (replace with real photos when available)

Generated on 2026-12-11, no text, logos or faces. WebP, 1248-1280px, 100-130 KB. Keys are in `SITE_IMAGES`.

| File | Key | Where |
|---|---|---|
| `fabric-inspection.webp` | `workshop` | Landing "Why DealZone", About hero |
| `gallery-fabrics.webp` | `fabrics` | Landing gallery, sign-up page brand panel |
| `gallery-yarns.webp` | `yarns` | Landing gallery |
| `gallery-workshops.webp` | `workshops` | Landing gallery, About "how it works" (behind the flow steps in `MockupCards.jsx`) |
| `supplier-swatches.webp` | `suppliers` | About, suppliers card |
| `rfqs-competitive-pricing.webp` | `rfq` | Landing step 1, About buyers card (office with a laptop: an RFQ/quote screenshot would fit better) |

Landing steps 2 and 3 and the About "how it works" image use coded mockups (`components/public/MockupCards.jsx`, AR/EN, labelled "illustrative example", sample figures only).

The old `about-why-choose-us.webp` (metal machining workshop) was deleted.
