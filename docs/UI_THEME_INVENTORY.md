# Active theme, typography and RTL inventory

P2-02, **2026-11-28 (Cairo)**, `main` at `39d5ac6` with the existing uncommitted changes. Source inventory and a narrow font-definition consolidation are verified. Broader color/control/token consolidation remains separate. This document supersedes runtime assumptions in the older design guide and TS token README; it does not change the brand or approve a redesign.

## Active sources and precedence

| Source | Observed responsibility |
| --- | --- |
| `frontend/src/main.jsx` | Imports `styles/globals.css`; initializes document language/direction before mounting React |
| `frontend/src/styles/globals.css` | Imports Tailwind; defines `@theme`, unlayered `:root` compatibility values, base/component layers, global helpers and keyframes |
| `frontend/vite.config.js` | React and `@tailwindcss/vite`; no separate Tailwind theme/config file was found |
| `frontend/src/components/animations/PageTransition.css` | Imported through the animation component; route animation and its reduced-motion override |
| Component/page classes and local styles | Active colors, typography, radii, spacing, transitions and layout; their utilities can override lower-layer defaults |
| `frontend/index.html` | Requests Inter/Cairo weights 300–800 through a Google Fonts stylesheet; no local font files were found in `public/` |
| `uiStore.js` / `useTranslation.js` | Language changes update document `lang`/`dir` and `data-lang`; dictionary lookup does not create a second theme |
| `frontend/src/styles/tokens/*.ts` | Five retained, inactive token modules. No application JS/JSX import reaches them; do not adopt their values as effective runtime CSS. |

The opening CSS contains **82 `@theme` declarations** and **50 direct `:root` declarations**. **33 property names overlap**: 27 values match textually, five shadows use different `rgba(...)`/`rgb(... / ...)` spellings, and `--radius-sm` actually differs. This is a PostCSS declaration inventory, excluding comments; see [source evidence](performance/p2-02-theme-source.json). The layers/namespace and actual callers must be checked before deleting any overlap.

## Brand, semantic values and current callers

| Concern | Source value | Existing consumers / limits |
| --- | --- | --- |
| Main brand | Navy `#06245B`, cyan `#00D9F5`, blue `#1266D6`, white `#FFFFFF` | Present in theme/root and many direct component classes, including Button, Navbar, Sidebar, Avatar, form controls and pages |
| Secondary/background | Ice `#EAF4FF`, cloud `#F4F7FB`, slate `#64748B`, deep blue `#123878` | Shell canvas, cards, hover states, secondary text; preserving role/context matters more than replacing every matching hex string |
| Semantic palette | Success `#10B981`, warning `#F59E0B`, error `#EF4444`, info `#3B82F6` | Badge/Alert and workflow states also select darker foreground variants. A global hex replacement could change a status role. |
| Spacing | `@theme --spacing-*` and compatibility `:root --space-*` use matching 4px-based values | Helpers use `--space-*`; components predominantly use Tailwind utilities. Both namespaces remain available. |
| Radii | Theme/scaffolding `--radius-sm: 0.25rem`; unlayered root overrides it with **0.375rem** | Browser root value is `.375rem` in all captures. Other shared radius values match. This difference was preserved, not resolved by assuming the guide's value is correct. |
| Cards/controls | Card's default uses `rounded-lg`; Button md uses `rounded-xl` and height 40px | The old guide's single radius/44px-target descriptions do not establish actual uniform component behavior. P3-02 owns control semantics and touch targets. |
| Shadows | Theme/root, direct Card values and page-specific arbitrary values coexist | Five overlapping shadow values use alternate syntax. No blanket deletion or normalization was made. |
| Z-index | Theme/root layers 1000–1070 coexist with actual component values | Modal and supplier drawer have their own layer values. No stack consolidation was made. |

A source-text scan found repeated palette literals across current UI files (for example Button, Input, FormControls, Badge and Avatar). Their roles differ, and some source modules are demos or unused declarations. The scan is not a count of visible controls and does not authorize a global replacement. P3-02 should select one actual shared control and its callers after API/form contracts are characterized.

## Typography and the implemented change

Before this slice, the same complete font stacks were repeated under two pairs of CSS property names:

| Canonical theme property | Existing compatibility name | Stack |
| --- | --- | --- |
| `--font-latin` | `--font-en` | Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif |
| `--font-arabic` | `--font-ar` | Cairo, Tahoma, Arial, sans-serif |

The **only runtime edit** replaces the two repeated root strings with `var(--font-latin)` and `var(--font-arabic)`. Callers keep their original property names. The compiler now retains the two canonical theme variables, and browser custom properties resolve to the original stacks. Both actual Inter and Cairo rendering were verified through Chrome's platform-font inspection, not inferred solely from computed `font-family` or `document.fonts.check`.

Typography is not uniformly fluid. The theme's H1 formula is `clamp(1.5rem, 2vw + 1rem, 2rem)`, while `.text-fluid-h1` uses `clamp(1.5rem, 5vw, 2rem)`; base H1 is 2.25rem, and pages often apply explicit utility sizes. These declarations and the fixed reference scale in the old guide have distinct effects. No heading formula or class was changed here.

The built CSS grew from **104,310 to 104,374 raw bytes (+64 bytes)** because the canonical font properties are retained. This is a maintenance change with verified visual parity, not a measured speed or payload improvement.

## Responsive, direction and motion behavior

- Theme breakpoints and TS reference values agree: **640 / 768 / 1024 / 1280 / 1536 px**. Browser coverage also includes **320 and 390 px**.
- The active `.container` helper is width 100%, max-width 1280px, centered with logical margins/padding; padding changes at 640 and 1024px. The separate Container component has explicit size variants and utility-based padding. They are not a single interchangeable API.
- Direction changes select the body font. Shell spacing commonly uses `ms`/`ps`/`pe`/`me`; physical left/right rules also exist in effects and feature layouts. No general left/right conversion was attempted.
- `html, body` hide horizontal overflow. Equal root scroll/client widths therefore do not prove every child fits. Existing narrow-header/logo clipping is visible in both versions, notably at 320px, and remains a separate shell/layout issue for P3-03.
- PageTransition disables its animation under reduced motion. The normal 200ms duration was checked separately at 390px in both languages. Global helper keyframes and every other motion effect were not certified by these checks.
- Selected login/offer submit text uses navy on cyan: computed contrast **8.676:1** in the captured states. Keyboard Tab, input rings and catalog focus outlines were checked. This is named-case evidence, not a site-wide contrast/accessibility certification.

## Before/after verification

The [browser harness](performance/p2-02-theme.browser.mjs) serves two actual production builds with fixed in-process catalog/RFQ/auth fixtures. It performs **42 comparisons / 84 captures**:

| Dimension | Cases |
| --- | --- |
| Routes | Login, marketplace catalog, supplier RFQ offer form |
| Language/direction | English/LTR, Arabic/RTL |
| Widths | 320, 390, 640, 768, 1024, 1280, 1536 px; viewport height 900 |
| Compared properties | 50 compatibility properties, body font/direction, selected element styles and geometry, document widths, rendered platform fonts, keyboard/focus styles |
| Pixel comparison | **42/42 pairs identical**, full-page RGB pixels; no tolerance, ignored regions or image masks |
| Errors/requests | No uncaught page errors or unmapped synthetic API requests; actual API/SQL was not used |

Google Fonts was primed once per language with only the two declared CDN hosts allowed. The harness retained four successful CSS/font responses, hashed them, and replayed identical bytes for both builds. It observed **Inter for English and Cairo for Arabic**, with no font-host failure. This checks those captured resources; it is not a future CDN-availability guarantee.

Raw [runtime evidence](performance/p2-02-theme-results.json), [exact pixel results](performance/p2-02-theme-pixels.json) and [source declaration evidence](performance/p2-02-theme-source.json) are retained. Full screenshots and the inspected contact sheet are retained under the task-specific ignored `scratch/theme-audit-20261128-0bee38e7a00e41f0b9eb81caa753d0a8/` directory, whose absolute path is recorded in the runtime JSON. Chrome **158.0.8127.38**, existing scratch Playwright, Node **22.16.0** and Pillow **11.2.1** were used; no package installation was needed.

To reproduce with baseline and updated production builds from the repository root:

```powershell
$env:DEALZONE_PLAYWRIGHT = (Resolve-Path scratch/avatar-browser/node_modules/playwright).Path
$env:DEALZONE_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node docs/performance/p2-02-theme.browser.mjs $beforeBuild $afterBuild $outputJson $screenshotDirectory
```

Both production builds passed. A final build after documentation changes matched all **104 asset files** of the browser-verified build, including their hashes. `npm test` passed **219/219 component tests in 12 files and 5/5 contract groups** on 2026-11-28. Existing application tests and fixtures were unchanged. The first QA attempt sampled a transitioning focus color; the harness was corrected to await finite CSS transitions before comparison, without changing application focus behavior.

## Remaining scope and next dependency

The active CSS and its effective overrides are now documented, and the duplicate font-stack strings have one runtime definition per language. Remaining palette/spacing/shadow/control consolidation, the radius discrepancy, clipping, touch-target review and broader motion/localization checks require their own named evidence and acceptance. The TS files remain preserved. The next dependency task is **P2-03**, characterizing the existing transport/query/auth/validation behavior before P3-02/P3-04 changes; no bulk visual rewrite or database action follows from this inventory.
