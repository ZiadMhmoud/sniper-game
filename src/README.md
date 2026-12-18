# src — كود اللعبة (المتصفح)

| فولدر | فيه إيه |
|---|---|
| [`game/`](game/README.md) | الماتش نفسه: الحلقة، الفيزياء، القتال، الخصم، التحكم، الـHUD |
| [`world/`](world/README.md) | الخريطة وشكل الحارة (مباني، عربيات، نخل، سما) |
| [`actors/`](actors/README.md) | الشخصيات والسلاح وعقل البوت والمارة والطيارات |
| [`effects/`](effects/README.md) | التأثيرات والصوت (تكسير، إزاز، رصاص، أثر الطلقة) |
| [`menu/`](menu/README.md) | القايمة الرئيسية وكل شاشاتها |
| [`shared/`](shared/README.md) | حاجات المنيو واللعبة الاتنين بيستخدموها (إعدادات، تقدم، اتصال) |

صفحتين بس في الفولدر الرئيسي: `menu.html` بيبدأ من `menu/main.js`، و`index.html` بيبدأ من `game/main.js`.

المسارات بتاعة الملفات (`assets/...`, `anim/...`) بتتحسب من الصفحة نفسها وموجودة في `public/`، فنقل ملف كود مابيغيرهاش.

## عايز تضيف حاجة؟

| عايز | عدّل في |
|---|---|
| ساتر جديد أو تغيير الخريطة | `world/map.js` (ولو هتستخدم سيرفر Rust: `server-rs/map.json` كمان) |
| مكان جديد الخصم يستخبى فيه | `SPOTS` في `actors/bot.js` |
| صعوبة وأسلوب البوت | `actors/bot.js` و`game/opponent.js` |
| دم، ضرر، تعمير | `game/combat.js` والثوابت في `game/state.js` |
| سرعة اللاعب والنط | `game/physics.js` |
| زرار أو تحكم | `game/input.js` (واللمس `game/touch.js`) |
| حاجة على الشاشة | `index.html` (HTML) + `game/game.css` + `game/hud.js` |
| سلاح أو شخصية في المتجر | `menu/menu-data.js` |
| شاشة جديدة في المنيو | ملف في `menu/` يسجل نفسه في `screens`، وتعمل له `import` في `menu/main.js` |

بعد أي تعديل: شغّل الاختبارات ([tests](../tests/README.md)) وافتح `index.html#test`.
