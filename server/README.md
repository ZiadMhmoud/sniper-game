# server — سيرفر الحسابات اللي اللعبة متوصلة بيه دلوقتي (Node)

```powershell
pnpm server
```

قبل أول تشغيل: PostgreSQL شغال، وقاعدة بيانات اسمها `sniper`، وملف `.env` في الفولدر الرئيسي فيه `DATABASE_URL` و`JWT_SECRET` (المثال في `.env.example`). جدول `players` بيتعمل لوحده.

| ملف | بيعمل إيه | بورت |
|---|---|---|
| `server.js` | بيشغّل الـAPI. أوضة Colyseus فيه لسه موجودة، بس اللعبة بقت تتصل بـ`apps/game-server` (`pnpm match`) | 2567 |
| `api.js` | دخول، أصدقاء، أفضل 10 (بعدد القتلات)، التقدم، وشراء وتفعيل الشخصيات (`POST /char`). بيانات اللعب في `data.json` | 2568 |
| `accounts.js` | الحسابات: [`@colyseus/auth`](https://docs.colyseus.io/auth/module) للتسجيل والدخول، والتخزين في PostgreSQL | |
| `bot-brain.js` | خطة البوت من Claude (محتاج `ANTHROPIC_API_KEY`) | |

ده النموذج الأول. البديل اللي بيتبني: `apps/api` و`apps/game-server`.
الأوضة مابتقبلش غير لاعب مسجّل دخول. مفيش لسه «نسيت كلمة السر».
السيرفر بيثق في مكان اللاعب وإصابته، فماينفعش لماتشات مع ناس غرباء.
