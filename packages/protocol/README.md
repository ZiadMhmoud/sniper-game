# packages/protocol — شكل الرسايل بين اللعبة والسيرفر

المصدر الوحيد: `proto/sniper/v1/game.proto`. بعد ما تعدّله:

```powershell
pnpm gen
```

| ملف | بيعمل إيه |
|---|---|
| `proto/sniper/v1/game.proto` | تعريف الرسايل |
| `src/gen/` | TypeScript متولد (ماتعدّلوش بإيدك؛ الـCI بيتأكد إنه محدّث) |
| `src/index.ts` | التصدير و`PROTOCOL_VERSION` |
| `buf.yaml`, `buf.gen.yaml` | إعدادات التوليد |

جانب Rust بيتولد لوحده وقت build بتاع `apps/game-server`.
