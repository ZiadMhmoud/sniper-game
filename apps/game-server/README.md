# apps/game-server — سيرفر الماتش الجديد (Rust: tokio + axum)

السيرفر هو اللي بيقرر: العميل بيبعت نيته (اتحرك، اضرب) مش مكانه. لسه في أوله ومش متوصل باللعبة.

```powershell
pnpm test:game-server
```

| ملف | بيعمل إيه |
|---|---|
| `src/main.rs` | `/ws` و`/health` وحلقة 20 مرة في الثانية |
| `src/proto.rs` | أنواع الرسايل المتولدة من `packages/protocol` |
| `build.rs` | بيولّد Rust من ملف `.proto` |
| `Dockerfile` | صورة الإنتاج |
