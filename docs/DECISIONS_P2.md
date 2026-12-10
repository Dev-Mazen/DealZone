# قرارات مرحلة التشطيب P2 (فرع `feat/p2-polish`)

كل قرار هنا اتاخد أثناء تنفيذ بنود `docs/FINAL_AUDIT.md` بعد موافقة يوسف. الأكواد والأسماء بالإنجليزي.

## A-11 + A-03: قاعدة التوثيق

**القاعدة:** «المستوى 1: سجل تجاري + بطاقة ضريبية (اختياريين، لكنهم الأساس). من غيرهم أو لو ناقص واحد: زيارة ميدانية (المستوى 2) بقايمة الـ6 نقاط».

- **مسار الطلب بيتحسب، مش بيتخزن.** `VerificationRules.RouteFor` في `Domain/Companies/SupplierVerification.cs` هي المصدر الوحيد:
  - المورد رفع الاتنين → `Documents`.
  - رفع واحد أو ولا حاجة → `FieldVisit`.
  - فما احتجناش حالة جديدة ولا عمود جديد للحالة.
- **التقديم:**
  - المورد يقدر يقدّم من غير أي مستند.
  - المشتري لازم يرفع واحد على الأقل (السجل أو البطاقة)، لأن مفيش زيارة ميدانية للمشترين. الكود: `verification.documentRequired`.
- **الاعتماد بالمستندات:**
  - المورد لازم يكون رافع الاتنين. غير كده الأدمن يكمّل زيارة ميدانية، والكود `verification.fieldVisitRequired`.
  - المشتري يكفيه واحد.
- **رفع المستند الناقص في أي وقت:**
  - المورد يقدر يضيف السجل أو البطاقة لو مش مرفوعين، وهو قيد المراجعة أو بعد ما اتوثّق بزيارة ميدانية.
  - ماينفعش يستبدل ملف مرفوع وهو قيد المراجعة.
  - رفع الملف ما بيغيّرش الحالة ولا المستوى.
- **رقم البطاقة الضريبية في التسجيل بقى اختياري** زي السجل التجاري:
  - Validator وفورم التسجيل اتعدلوا. الصيغة بتتراجع بس لو اتكتب رقم.
  - Migration `MakeTaxIdOptional`: العمود بقى nullable والـ unique index بقى filtered (`[TaxIdNumber] IS NOT NULL`).
    - إضافية ومفيهاش تعديل بيانات.
    - الـ Down بيقف (`THROW 50015`) لو في شركة من غير رقم، نفس قاعدة البند 14.
    - اتجربت up → down → up على `DealZoneDb_P1Test` بس.
- **الرسائل:**
  - صفحة التوثيق ولوحة التحكم بيقولوا بوضوح إن هتتعمل زيارة ميدانية، وإنه يقدر يرفع الناقص في أي وقت.
  - رسالة النجاح بتقول نوع التوثيق الحقيقي (`verification.approved.Documents` / `FieldVerified`).
  - رسائل "لازم السجل التجاري والبطاقة الضريبية" في صفحات العروض والطلبات والصفقات والشحنات ودليل الموردين اتشالت، واتحط مكانها نص عام بيذكر الطريقتين.
- **طابور الأدمن:**
  - كل طلب عليه شارة «مراجعة مستندات» أو «مرشّح لزيارة ميدانية».
  - زرار «اعتماد» بيتقفل لطلبات الزيارة الميدانية.
- **الموردين المتوثقين قبل كده:** ماتغيّرش حالتهم ولا مستواهم. عليهم اختبار، والتقرير في `docs/reports/VERIFIED_SUPPLIERS_A11.md`.

## L-03: الموقع الإلكتروني بيانات تواصل

- في الملف العام: الموقع بيظهر للشركة نفسها وللأدمن، وللطرف التاني بس بعد ما الاتنين يأكدوا أمر الشراء. القاعدة هي `ContactVisibility.CanSeeCompanyContact` / `IsDealConfirmed`.
- في دليل الموردين: الموقع مش بيرجع لحد غير الشركة نفسها والأدمن. اللي عنده أمر شراء متأكد يفتح الملف.
- لو الأوردر اتلغى، الموقع يستخبى تاني (نفس القاعدة).

## L-04: عناوين الشحنات

- `PickupAddress` و `DeliveryAddress` ومكان أحداث التتبع في الـ API القديم للشحنات بقوا بيرجعوا بس للأدمن، أو للطرفين بعد تأكيد أمر الشراء.
- «من / إلى» في قايمة الشحنات (مدينة + محافظة) فضلوا زي ما هم، لأن المنطقة مسموح تظهر قبل التأكيد.

## T-03 + T-04: formatter واحد للأرقام والتواريخ والعملة

- قرار يوسف (أ): الأرقام لاتيني 0-9 في العربي، وأسماء الشهور عربي. العملة «ج.م» بعد المبلغ في العربي، و «EGP» قبل المبلغ في الإنجليزي.
- **المصدر الواحد:** `utils/format.js`.
  - اللوكيل العربي `ar-EG-u-nu-latn`.
  - `formatCurrency(amount, lang, decimals, currency)`.
  - `formatNumber` و `currencyLabel`.
- **الـ hook:** `hooks/useFormat.js`، وهو اللي المكونات بتستخدمه. بياخد اللغة من الـ store وبيتحدّث لما اللغة تتغير.
- **النداءات القديمة اللي من غير لغة (43 نداء):** بقت بتاخد لغة الواجهة تلقائياً بدل `'en'`. ماغيّرتش كل سطر فيهم عشان الـ diff يفضل صغير. أي كود جديد بيستخدم `useFormat`.
- **باج `DealsListPage`** (العملة كانت بتتبعت مكان اللغة) اتصلّح، وكمان نفس الباج في `DashboardPage` و `MyOffersPage`.
- **كل `toLocaleString` و `new Intl` و `'ar-EG'`** اللي كانت جوه الصفحات اتشالت:
  - Marketplace، Negotiations، NegotiationDetail، SupplierProducts.
  - DirectPurchaseModal، NegotiationOfferModal، FormControls.
  - AdminCatalog، AdminCommission، CompanyProfile.
- **«EGP» الثابتة** في `SupplierProductsPage` بقت من الـ formatter.
- **اختبار حارس** (`utils/format.test.jsx`):
  - بيتأكد من الشكل في اللغتين.
  - بيفشل لو حد رجّع `toLocaleString` أو `new Intl` أو `'ar-EG'` في مكوّن.
  - بيفشل لو حد بعت العملة مكان اللغة.
- **رسالة قبول التفاوض** كانت بتقول «صفقة ملزمة». اتعدلت: «هيتعمل طلب، وأمر الشراء بيبقى رسمي لما الطرفين يأكدوه» (نفس روح A-02).

## A-02: الكلام التسويقي

- كل وعد بـ «صفقة ملزمة وقت قبول العرض» أو «تجميد أسعار» أو «لوجستيات لحد باب المصنع» أو «فحص مضمون» اتشال. ده كان في:
  - الرئيسية وعن DealZone.
  - الصفقات والعروض.
  - التحليلات وملف الشركة والتسجيل.
- النص الجديد بيقول اللي بيحصل فعلاً:
  - أمر شراء مرقّم (DZ-xxxx) والطرفين بيضغطوا «تأكيد»، وده السجل الرسمي.
  - المورد هو اللي بيشحن.
  - المشتري بيدفع للمورد مباشرة.
- خطوات «إزاي بيشتغل» بقت قايمة واحدة (`components/public/howItWorks.js`)، بتستخدمها الرئيسية وعن DealZone.

## T-02: النصوص الإنجليزي بس

- اتنقلوا لـ i18n:
  - مكونات الواجهة: Modal، Toast، Alert، Tag، Spinner، Logo، Footer.
  - الإشعارات.
  - placeholder اسم التسجيل.
  - صفحة الكتالوج في الأدمن.
  - صفحة تفاصيل الشحنة كلها.
- مثال «حديد تسليح» في فورم المنتج بقى مثال قماش، لأن النسيج هو القطاع المفتوح.
- **صفحة شركاء الشحن في الأدمن (`AdminShippingPage`) ما اتترجمتش.**
  - البند A-07 بيقفلها بـ flag OFF وبيشيلها من القايمة.
  - فورم «إنشاء شحنة» فيها بيستخدم الـ endpoint القديم اللي البند D-04 بيقفله.
  - هتتترجم لو اتقرر ترجع.

## A-04 / A-05 / A-09 / A-12 / T-12 / T-13: الكلمات والأسماء

- **A-04:** كلمة واحدة «موثّق / Verified». «معتمد» و «Certified» و «رسمياً» اتشالوا من الصفحات.
- **A-05:** الفوتر بقى فيه جملة عامة: «منصة B2B لتوريد الخامات في مصر».
  - ما حطيتش أسماء قطاعات في الفوتر، عشان لما قطاع يتفتح من الأدمن النص مايبقاش غلط.
  - «DealZone Egypt (ديل زون)» بقت «DealZone».
- **A-09:** فقرة «الوسطاء» في «عن DealZone» بقت عن مشكلة «مفيش سجل متراجع للموردين».
- **A-12:** «عقود الشراء/البيع» و «الصفقات التجارية» في القايمة بقوا «طلباتي / Orders» (الأدمن: «الطلبات»). عناوين صفحة الطلبات بقت «طلبات الشراء/البيع».
- **T-12:** بيانات السواق في كارت الشحنة بقت كل قيمة في سطر لوحدها، والموبايل واللوحة جوه `<bdi dir="ltr">`.
- **T-13:**
  - «Leave Review / Leave a Review» اتوحدوا: «Rate the other party».
  - شروط الطلب المباشر بقت بتتخزن كمفتاح (`terms.directPurchase.standard`)، وبتتترجم في صفحة الطلب والـ PDF.
  - الصفوف القديمة اللي فيها النص الإنجليزي بتتعرض مترجمة برضه. ماعدّلتش أي داتا قديمة.

## T-10 / L-06 / L-07: صفحة 404 وعنوان الصفحة

- **L-06:** أي رابط غلط بيفتح صفحة «الصفحة مش موجودة» باللغتين، بدل ما يرجّع المستخدم للرئيسية من غير ما يفهم. فيها زرار:
  - «روح للوحة التحكم» لو المستخدم داخل بحسابه.
  - «روح للصفحة الرئيسية» لو زائر.
- **T-10:** مكوّن واحد `components/common/RouteMeta.jsx` بيغيّر عنوان التاب والـ meta description حسب الصفحة واللغة.
  - الجدول `ROUTE_TITLES` بياخد أطول بادئة مطابقة للمسار.
  - أي صفحة مش في الجدول بتاخد عنوان الرئيسية.
- **L-07:** صفحة تفاصيل التفاوض بقت ورا نفس الـ flag بتاع قايمة التفاوض (`PRODUCT_NEGOTIATION`).
- عنوان الرئيسية بالعربي «منصة B2B لتوريد الخامات في مصر». الشعار الإنجليزي بيفضل في عنوان الإنجليزي.

## L-01 + S-06 + T-08: أرقام لوحة الأدمن

- **قاعدة واحدة لـ «حجم التداول»** في الإجمالي وفي كل شهر: `AdminService.CountsAsTradedVolume`.
  - الطرفين أكدوا أمر الشراء.
  - والحالة واحدة من: Confirmed، DepositPaid، Delivered، Completed، Rated.
  - الملغي والمتنازع عليه والـ Legacy مش بيتحسبوا.
- **فلتر التاريخ بقى على كل الأرقام:**
  - العروض المقبولة والمرفوضة.
  - المشترين والموردين النشطين (اللي بعتوا طلب أو عرض في الفترة).
  - توزيع القطاعات.
- **حاجتين مش بيتأثروا بالفلتر:**
  - النزاعات: جدولها مفيهوش تاريخ إنشاء، فبتفضل إجمالي من الأول. ماضفتش عمود (ده migration، ومش في البند).
  - رسم آخر 6 شهور: ثابت، لأنه خط زمني.
- **الأداء (S-06):** 12 استعلام مجمّع (GroupBy) بدل حوالي 50 استعلام منفصل.
- **T-08:**
  - السيرفر بيبعت `PeriodStartUtc` (أول يوم في الشهر). الفرونت بيكتب اسم الشهر حسب اللغة (`formatMonth` / `useFormat().month`).
  - `Period` بقى `yyyy-MM` ثابت بدل «Dec 2026» الإنجليزي. الحقل الجديد إضافة، فمفيش حاجة قديمة اتكسرت.
- الاختبار: `IntegrationTests/Admin/AdminAnalyticsTests.cs`.

## L-08: نسبة الضريبة من الإعدادات

- endpoint عام جديد `GET /api/v1/settings/public` بيرجّع `{ vatRate }` من `PricingSettings:VatRate`. مفيهوش أي قيمة سرية.
- اخترت endpoint منفصل بدل ما أغيّر شكل `/features`، لأن الفرونت بيقرا `/features` كـ قاموس flags.
- نافذة الطلب المباشر بتحسب التقدير بـ `orderEstimate`. لو النسبة لسه ما وصلتش، الضريبة والإجمالي بيظهروا «—» بدل رقم متخمّن.
- اختبار بيفشل لو `0.14` أو `VAT_RATE` رجعوا في النافذة.

## S-01: الإيميلات في اللوج

- دالة واحدة `LogMask.Email` (`Application/Common/Privacy/LogMask.cs`): `mona@x.com` بتبقى `m***@x.com`.
- اتطبقت على:
  - كل لوجات `SmtpEmailService`، ورسالة الـ exception بتاعته.
  - لوج فشل إيميل قرار التوثيق في `AdminService`.
  - `AdminUserSeeder`.
- `DevelopmentEmailService` ما اتغيّرش. ده بيشتغل في الـ Development بس، ووظيفته إنه يطبع الإيميل واللينك عشان نجرّب.

## P-07: حد لطلبات webhook الشحن

- policy جديدة `shipping-webhook`: عدد الطلبات لكل IP في الدقيقة من الإعدادات (`RateLimiting:WebhookPermitLimit`، الافتراضي 120).
- الرقم أعلى من حدود تسجيل الدخول، لأن شركة الشحن بتبعت أحداث كتير ورا بعض.
- الحد بيعتمد على إن الـ IP الحقيقي يوصل للسيرفر (S-03). ده مكتوب لعمر في `docs/SECURITY_TODO.md`.

## S-05 + S-03: الـ headers وIP العميل

- **S-05:** الـ headers اتضافت في `frontend/vercel.json`: CSP، X-Frame-Options، Referrer-Policy، Permissions-Policy، HSTS، nosniff.
  - مكتوب لعمر النسخة المطابقة لـ Azure Static Web Apps، من غير ما نفترض أنهي استضافة.
  - اتجربت على build الإنتاج محلياً: الصفحة اشتغلت والخطوط حمّلت ومفيش أخطاء CSP.
  - `connect-src` و `img-src` فيهم `https:` لحد ما دومين الـ API يتحدد. عمر يضيّقهم بعدها.
- **S-03:** توثيق بس (قرار يوسف)، في `docs/SECURITY_TODO.md` القسم 6:
  - الاختيارين: `ASPNETCORE_FORWARDEDHEADERS_ENABLED` أو KnownProxies.
  - خطوات التجربة على staging.

## S-09 + S-10: أداء صغير

- **S-09 (backfill الإشعارات):**
  - بقى بيقرا الصفوف بـ keyset paging على `Id`. القديم كان بيبعت كل الـ Ids اللي ما اتطابقتش في قايمة `NOT IN` بتكبر مع كل دفعة.
  - لو التشغيل ما لقاش حاجة يحوّلها، بيكتب في اللوج إن الإعداد يتقفل للبيئة دي.
  - الإعداد الافتراضي فضل `true`، عشان أي بيئة جديدة تشغّله أول مرة.
  - قفله بعد أول تشغيل (`Notifications:BackfillTemplates=false`) شغل عمر لكل بيئة. ماعملتش عمود «اتراجع» جديد عشان مفيش migration.
- **S-10 (الخطوط):**
  - Cairo وInter بقوا 4 أوزان بس (400 و500 و600 و700) بدل 6، مع `display=swap`. اختبار بيتأكد.
  - **أثر بصري صغير:** `font-extrabold` (800) مستخدمة 67 مرة و `font-black` (900) 3 مرات. دلوقتي بيترسموا بوزن 700، يعني العناوين التقيلة أخف شوية.
  - استضافة الخطوط عندنا ما اتعملتش (اقتراح مش مطلوب).

## D-01 + D-02: ملفات ومكتبات مش مستخدمة

- اتحذفت (بـ `git rm`): `CatalogPage` وlazy import بتاعها، مكونات `composite/*` واختباراتها، `AreaTrendChart`، `contracts.js`، `dataInput.js`، `EntranceAnimation.demo.jsx`، صفحات العرض والتجربة، `ButtonTestPage` (ومعاها route الـ dev بتاعها `/button-test`)، و`Card.test.js` المكرر. `CatalogPage` اتشالت كمان من قايمة الاستثناءات في `format.test.jsx`.
- **`components/animations/index.js` فضل**: المراجعة قالت إنه مش مستخدم، لكن `AppLayout.jsx` بيعمل منه `import { PageTransition } from '../animations'`.
- `i18next` و`react-i18next` اتشالوا من `package.json` والـ lock (`npm uninstall`).

## D-03 + D-09 + A-10: تنضيف الريبو

- **اتحذف:** `.kiro/`، `obj/*.targets`، `frontend/scratch-browser-test.js`، `frontend/test-container.html`، `frontend/TASK_*.md` (3)، `DETAILED_KNOWLEDGE_PART1.txt` (فاضي)، وصورتين واتساب + صورة Tenders من `Materials/`.
- **اتنقل لـ `docs/archive/`** وعليه سطر «قديم ومش مرجع / Old, not a reference»: ملفات المعرفة والحالة (`ALL_KNOWLEDGE_DETAILED`، `COMPLETE_*`، `STATUS_PART1/2`، `DEALZONE_UI_UX_STATUS_COMPLETE`)، `FINAL_PRE_DEPLOYMENT_AUDIT`، `DEALZONE_DEMO_*` (3)، `DATABASE_DEPLOYMENT`، `MONSTERASP_DEPLOYMENT_GUIDE`، `FRONTEND_ARCHITECTURE_SPEC`.
- **فضل في الـ root:** `README.md`، `CLAUDE.md`، و`DEPLOYMENT*.md` و`VERCEL_DEPLOYMENT.md` و`MONSTERASP_DEPLOYMENT.md` و`DEPLOYMENT_READINESS_REPORT.md` (مفيهمش escrow/tender/auction). `DEPLOYMENT.md` اتعدّل فيه مسار سكريبت الـ SQL وعليه تحذير.
- **SQL (D-09):** 9 ملفات من `backend/docs/migrations/` + `migrate-production.sql` + `add-profile-avatar.sql` اتنقلوا لـ `docs/archive/sql/`، وأول سطر في كل واحد: `DO NOT RUN`، والمرجع EF migrations بس.
- **`frontend/.env`** خرج من git (`git rm --cached`) واتضاف في `.gitignore`. `.env.example` فيه الاسم بس وقيمة localhost.
- **README:** اتكتب من الأول على الفكرة الحالية (RFQ، النسيج مفتوح بس، من غير escrow ولا مناقصات ولا «certified»). الكود ماتلمسش.

## P-10: إيميل بالإنجليزي

- اختبار جديد `EnglishUser_GetsAFullyEnglishEmail_FromNotificationToSender`: مستخدم لغته `en` → إشعار حالة طلب → الـ outbox → المُرسِل. بيتأكد إن الإيميل `dir="ltr"` ومفيهوش ولا حرف عربي في الموضوع ولا النص ولا الـ HTML (بما فيها اسم الحالة)، وفيه رقم الطلب واللينك.

## P-09: جولة الأدمن (على `DealZoneDb_P1Test` بس)

- حساب اختبار اتسجّل عبر الـ API على النسخة المعزولة، وإيميله اتأكد بـ SQL على `P1Test` بس، واتحوّل لأدمن عن طريق `AdminSettings:SeedAdminEmail` (الـ seeder اشتغل فعلاً). الباسورد اتولّد عشوائي وكان في `dotnet user-secrets` بس، **واتمسح مع الإعداد بعد الجولة**. الدخول في المتصفح كان بتوكن مؤقت اتمسح من الـ localStorage. السيرفرين اتقفلوا.
- اتفحصت 9 صفحات أدمن بالعربي والإنجليزي: `analytics`، `governorates`، `sectors`، `commission`، `operations`، `verification`، `catalog`، `disputes`، `shipping`. كلها اتفتحت من غير أخطاء.
- **تحليلات الأدمن على SQL Server شغالة:** `GET /admin/analytics` رجّع 200 بداتا حقيقية (استعلامات GroupBy من cd08e08).
- **اتصلّح:** سجل الصفقات في `/admin/operations` كان بيظهر `orderStatus.30` وأمثالها بالعربي، لأن الـ API بيرجّع حالة الصف رقم (الـ enum مش بيتحوّل لاسم). `orderStatusLabel` بقى بيحوّل الرقم لاسم (`normalizeOrderStatus`) والصفحة بتستخدمها. اختبار اتضاف بالعربي والإنجليزي. ماغيّرتش شكل الـ API.
- **ماتصلحش (خارج النطاق):** مسجّل تحت «اكتشفت أثناء التنفيذ».

## اكتشفت أثناء التنفيذ

| # | الملاحظة | الملف | اتعمل إيه |
|---|---|---|---|
| X-01 | كارت لوحة التحكم كان بيقارن بحالات مش موجودة (`ChangesRequested`, `Draft`, `NotSubmitted`). النتيجة إن المورد اللي لسه ما قدّمش كان بيشوف «قيد المراجعة». | `frontend/src/pages/dashboard/DashboardPage.jsx` | اتصلّح ضمن A-03، لأنه نفس الرسالة المطلوب تعديلها. |
| X-03 | مفتاح `notification.unread` كان موجود بمعنى «{count} غير مقروء»، فالفلتر بقى له مفتاح لوحده `notification.filter.unread`. | `NotificationsPage.jsx` | اتعمل. |
| X-02 | إشعار «Verification Application Submitted» نصه إنجليزي ثابت في الكود. | `VerificationService.cs` | ما اتعملش. تبع ترجمة الإشعارات (T-07 / T-01 backend). |
| X-04 | رسائل `ConflictException` / `NotFoundException` في `AuthService` (السطور 66 و 293 و 485) فيها الإيميل كامل. لو الـ middleware بيكتب رسالة الـ exception في اللوج، الإيميل هيبان. | `AuthService.cs` | ما اتعملش. مش في نطاق S-01 (اللي هو لوجات الإيميل). محتاج مراجعة مع T-07 (رسائل الأخطاء بالكود). |
| X-05 | صفحة `admin/catalog` نصوصها الثابتة إنجليزي في الوضع العربي («Categories (» و«Add Category» و«Code:»…). | `AdminCatalogPage.jsx` | ما اتعملش. تبع T-02. |
| X-06 | صفحة `admin/shipping` كلها إنجليزي في العربي («Manage integrated logistics…», «Add Provider»…) وفي الإنجليزي بتعرض بيانات الشركاء بالعربي (بيانات مدخلة). | `AdminShippingPage.jsx` | ما اتعملش. الصفحة نفسها موضوع A-07 (Group 2). |
| X-07 | أسماء القطاعات (`Textiles`, `Metals & Steel`, `Food Processing`…) بتظهر بالإنجليزي في العربي في `admin/analytics` و`admin/verification`، وفي الإنجليزي أسماء الـ catalog بالعربي (`منسوجات`). الظاهر إن الصفحات بتعرض اسم واحد من الداتا مش حسب اللغة. | `AdminAnalyticsPage.jsx`, `AdminVerificationPage.jsx`, `AdminCatalogPage.jsx` | ما اتعملش. تبع T-02. |
| X-08 | `DealLogRow.Status` (وغالباً غيره) بيتبعت رقم لأن مفيش `JsonStringEnumConverter` عام. الفرونت اتعالج في الصفحة دي بس. | `AdminReportsDtos.cs` | ما اتعملش. تغيير شكل الـ API لازم قرار. |
| X-09 | سكريبتات `backend/src/DealZone.Infrastructure/Persistence/Scripts/*.sql` (3 ملفات، منهم `Migration17_Repair_v2.sql`) لسه في مكانها ومعاها `backend/README.md` و`AGENTS.md` و`BACKEND_READINESS.md` بيشاوروا على `docs/migrations/`. | `backend/` | ما اتعملش (خارج D-09 المحدد). يتراجع مع عمر. |
