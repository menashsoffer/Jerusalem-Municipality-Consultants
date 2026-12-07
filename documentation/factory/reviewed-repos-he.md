# ריפואים חיצוניים שנבדקו

רשימת ריפואים שמנש ביקש לבדוק מה אפשר ללמוד מהם, מה נמצא ומה הוחלט. לפני שבודקים ריפו שוב, מסתכלים
כאן. סקילים שהועתקו לריפו רשומים גם במפה `.claude/skills/README.md`, והמפה גוברת.

| ריפו | מה זה | החלטה | תאריך |
| --- | --- | --- | --- |
| [storytold/craft-anything](https://github.com/storytold/craft-anything) | כללי עבודה משותפים לסוכנים | אומץ: AGENTS.md כמקור יחיד, קובץ מלכודות, תבנית PR, "איפה מוסיפים מה" (PR #391) | 5.12.2026 |
| [affaan-m/ECC](https://github.com/affaan-m/ECC) | אוסף גדול של סוכנים, סקילים ו-hooks | לא הותקן כולו. אומצו: click-path-audit, בדיקת תווים נסתרים, הגנה על קובצי הבדיקה (PR #430, #433) | 6.12.2026 |
| [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | סקיל "המפתח העצלן": השינוי הקטן ביותר | כבר מותקן (`ebd8654`). אומץ: הערות `shortcut:` ורשימת חוב (PR #445) | 6.12.2026 |
| [Nutlope/hallmark](https://github.com/Nutlope/hallmark) | עיצוב אתרי שיווק בלי מראה של AI, 50 ערכות | דולג: אין RTL. בדיקת "מה נשמר אחרי עיצוב מחדש" כבר מכוסה בבדיקות המסכים. נשאל שוב 7.12, ההחלטה לא השתנתה | 6.12.2026 |
| [blader/humanizer](https://github.com/blader/humanizer) | 26 סימנים של כתיבת AI | דולג: אנגלית בלבד. יש לנו plain-language | 6.12.2026 |
| [onyx-dot-app/onyx](https://github.com/onyx-dot-app/onyx) | פלטפורמת חיפוש וצ'אט ארגונית (RAG) | דולג: כבד (Docker, וקטורים, Redis). אולי לחיפוש בדוחות הפטור הסרוקים אם ה-OCR יחזור | 6.12.2026 |
| [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | סקיל לביקורת ושיפור עיצוב | עודכן ל-4.13.1 באישור (PR #449): ביקורת ממספרת כל ממצא ובודקת מה תוקן מאז הריצה הקודמת. נבדק שוב 7.12: אין גרסה חדשה | 6.12.2026 |
| [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | מאגר CSV של סגנונות, פונטים וכללי UX עם חיפוש בפייתון | דולג: העיצוב קבוע ב-DESIGN.md, ו-impeccable ובדיקות המסכים מכסים נגישות וטפסים | 6.12.2026 |
| [mvanhorn/last30days-skill](https://github.com/mvanhorn/last30days-skill) | מחקר נושא ברשתות חברתיות ב-30 הימים האחרונים | דולג: אין מקורות ישראליים, לא קשור לרכש | 6.12.2026 |
| [D4Vinci/Scrapling](https://github.com/D4Vinci/Scrapling) | גריפת אתרים בפייתון עם בוררים מסתגלים ועקיפת חסימות | דולג: הסקריפטים שלנו רק מורידים PDF ו-Excel. לא עוקפים את חסימת הענן של העירייה | 6.12.2026 |
| [cathrynlavery/diagram-design](https://github.com/cathrynlavery/diagram-design) | 54 סוגי תרשימים כ-HTML ו-SVG | דולג: 6.5MB, אין RTL, כמעט אין תרשימים במסמכים. עיקרון שנשמר: תרשים דליל, עד 9 צמתים | 6.12.2026 |
| [meta/astryx](https://github.com/meta/astryx) | מערכת עיצוב של Meta (React ו-StyleX, בטא) עם CLI לסוכנים | לא עכשיו (החלטת מנש 6.12): בטא 0.7, ומעבר הוא כתיבה מחדש של כל המסכים. לבדוק שוב כשתצא גרסה 1.0. יתרונות: RTL מובנה, 156 רכיבים, CLI לסוכנים | 6.12.2026 |
| [lucasmarkes/hairline](https://github.com/lucasmarkes/hairline) | 33 איורי קו איזומטריים שמגיבים לעכבר | דולג: קישוט, וכלי פנימי לא צריך אותו | 6.12.2026 |
| [heydamir/unslop](https://github.com/heydamir/unslop) | סקיל שמנקה ממשק שנראה "עשוי ב-AI" | דולג: impeccable מכסה. בדקנו מול כללי ה-RTL והעברית שלו: באתר אין `left`/`right` פיזיים, אין נטוי ואין ריווח אותיות, ו-`bdi` בשימוש | 6.12.2026 |
| [uizze.com](https://uizze.com/) | ספריית צילומי מסך ונכסי עיצוב לסוכנים, MCP בתשלום | דולג: בתשלום, אין RTL ואין קוד. האתר חסום מהענן | 7.12.2026 |
| [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | סקיל עיצוב לאתרי שיווק | נדחה ב-26.11 (אנימציות כפויות, אוסר מספרי רישום, hook בסוף כל תור). נבדק שוב 7.12 (`952435f`) בלי שינוי בהחלטה | 7.12.2026 |
| [emilkowalski/skills](https://github.com/emilkowalski/skills) | סקילים של אנימציה, פולישינג ומובייל | ארבעת הסקילים שלנו זהים למקור (`f2a50de`). חדש שם `fix-layout-shift`: ריצה חד-פעמית על האתר בלי התקנה (issue #461) | 7.12.2026 |
| [jakubkrehel/make-interfaces-feel-better](https://github.com/jakubkrehel/make-interfaces-feel-better) | 19 כללי פולישינג וטבלת ממצאים | לא הותקן, רובו חופף ל-impeccable ולאמיל. אומצו: מספרים ברוחב קבוע, כותרות מאוזנות, פינות מקוננות בהתאמה (issue #461). כלל הלחיצה `scale(0.96)` לא נלקח: ה-spring של 350ms גובר | 7.12.2026 |
| [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | הסקילים של Vercel | `web-design-guidelines` הועתק למפת הסקילים (`5a37a63`). `react-best-practices`: ריצה חד-פעמית על האתר בלי התקנה (issue #461). השאר ל-Next, Vercel ו-React Native | 7.12.2026 |
| [benjitaylor/skills](https://github.com/benjitaylor/skills) | stageshow: ממשק מזויף לדמו שיווקי | דולג: כלי פנימי לא צריך הדגמות שיווקיות | 7.12.2026 |
| [anthropics/skills](https://github.com/anthropics/skills) | הסקילים הרשמיים של Anthropic | דולג: `frontend-design` חופף ל-impeccable, `webapp-testing` חופף ל-verify ולבדיקות הדפדפן, ו-docx/xlsx/pdf כבר זמינים | 7.12.2026 |
