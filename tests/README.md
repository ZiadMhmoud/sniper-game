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
| `api-check.mjs` | الحسابات والأصدقاء وأفضل 10 (`pnpm api-check`) |
| `net-check.mjs` | لاعبين على سيرفر حقيقي (`pnpm net-check`) |

فحص اللعبة نفسها (فيزياء وضرب وخصم): `pnpm dev` وافتح `/index.html#test` واقرا الـconsole، المطلوب `all checks passed`.
