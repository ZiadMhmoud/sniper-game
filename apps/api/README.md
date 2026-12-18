# apps/api — الـAPI الجديد (Fastify + TypeScript)

لسه في أوله: فيه `/health` بس. اللعبة دلوقتي بتستخدم `server/api.js`.

```powershell
pnpm dev:api
```

| ملف | بيعمل إيه |
|---|---|
| `src/server.ts` | التشغيل |
| `src/app.ts` | الراوتس |
| `src/config.ts` | متغيرات البيئة وفحصها |
| `src/app.test.ts` | الاختبار (`pnpm test:api`) |
| `Dockerfile` | صورة الإنتاج |
