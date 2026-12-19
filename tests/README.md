# tests — الاختبارات

شغّلها من الفولدر الرئيسي:

```powershell
node tests/bot-check.mjs
```

| ملف | بيتأكد من |
|---|---|
| `bot-check.mjs` | أساليب البوت مختلفة وبيعاقب اللي مش جاهز يضرب |
| `brain-check.mjs` | ذاكرة البوت وطلب Claude (من غير مفتاح ولا تكلفة) |
| `route-check.mjs` | العربيات فضلت على الأسفلت |
| `progress-check.mjs` | XP والعملات والمهمات |
| `daily-check.mjs` | قاعدة تحدي اليوم والستريك ونص المشاركة |
| `api-check.mjs` | الحسابات والأصدقاء وأفضل 10 (`pnpm api-check`) |
| `net-check.mjs` | لاعبين على سيرفر حقيقي، ومحدش يدخل من غير تسجيل (`pnpm net-check`) |
| `rust-check.mjs` | `net.js` بتاع اللعبة قدام سيرفر Rust، بما فيه الرجوع بعد القطع (`pnpm rust-check`) |
| `db-check.mjs` | جدول الحسابات على PostgreSQL الحقيقي من `.env`، وبيمسح اللي ضافه |

فحص اللعبة نفسها (فيزياء وضرب وخصم): `pnpm dev` وافتح `/index.html#test` واقرا الـconsole، المطلوب `all checks passed`.
