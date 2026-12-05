# איפה מוסיפים מה

טבלה אחת לסוכנים ולאנשים: מה רוצים להוסיף, באיזה קובץ, ואיזו בדיקה צריכה לבוא איתו. הכללים
עצמם נמצאים ב-[AGENTS.md](../../AGENTS.md) וב-[כללי הקוד](../coding-standards-he.md). הרעיון נלקח
מ-`docs/extending.md` בריפו storytold/craft-anything (issue #387).

| מה מוסיפים | איפה | בדיקה ומה עוד |
| --- | --- | --- |
| טבלה, עמודה, אילוץ, פונקציה או מדיניות RLS | מיגרציה חדשה ב-`supabase/migrations/`, עם מספר גרסה גבוה מכל מה שב-main ובענפים פתוחים | בדיקת PGlite ב-`supabase/tests/`, לכל תפקיד. אחר כך `npm run types:db` כדי לעדכן את הטיפוסים. ב-production רק דרך `deploy-supabase` (ראו [טעויות שעשינו](pitfalls-he.md)) |
| נתיב בשכבת השרת `api` | תחום ב-`supabase/functions/api/domains/<domain>/`: `routes.ts`, `schemas.ts`, `service.ts`, `queries.ts`. תחום חדש נרשם ב-`api/app.ts` | בדיקה ב-`supabase/functions/tests/api-<domain>-test.ts`. כשנתיב מחליף פונקציית מסד נתונים, גם בדיקת parity. מדריך: [server-layer-guide-he.md](../server-layer-guide-he.md) |
| מוקאפ HTML מאושר | `documentation/design/mockups/<screen-id>.html` (ראו [README](../design/mockups/README-he.md)) | `npm run design:compare -- <screen-id>`, ואת הדוח מצרפים לתיאור ה-PR תחת Verification |
| פונקציית Edge אחרת | תיקייה ב-`supabase/functions/<name>/`, וקוד משותף ב-`_shared/` | בדיקה ב-`supabase/functions/tests/` מול `fetch` מדומה |
| כלי לבוט "מנש" | כלי קריאה ב-`_shared/assistant/tools.ts` או `tools-read.ts`. הצעת פעולה ב-`proposals*.ts`, והבוט לא כותב בעצמו. לכל כלי מצהירים אילו קריאות שרת הוא מכסה (`coverage.ts`) | בדיקה ב-`supabase/functions/tests/assistant-*-test.ts`. מה שהבוט יודע לעשות מתואר ב-`documentation/assistant/help-pack-he.md`, ואחריו מריצים את סקריפט הבנייה ב-`scripts/assistant/` |
| מסך | תיקייה ב-`web/src/features/<feature>/`, ונתיב ב-`web/src/app-shell/routes.tsx` | בדיקות יחידה ב-`tests/` שליד הקוד, ובדיקת דפדפן ב-`e2e/tests/` כשיש זרימה. אחר כך `npm run screen-map`, וכשמסך שנבדק משתנה גם `npm run e2e:screens:update`. עיצוב: `DESIGN.md` |
| רכיב ממשק משותף | `web/src/ui/` | בדיקה ליד הרכיב. בודקים קודם אם רכיב קיים מתאים |
| חוק עסקי באתר (סף, תוקף, מסלול) | `web/src/lib/rules/` או ליד התכונה | בדיקת יחידה עם ערכי גבול. חוק שמחייב את כולם נאכף גם במסד הנתונים |
| סקריפט חילוץ ב-Python | `scripts/` | `unittest` ב-`tests/`, ו-`ruff format --check . && ruff check .` |
| החלטה ארכיטקטונית | `documentation/decisions/NNNN-<name>-he.md`, במספר הבא | - |
| טעות שלא כדאי לחזור עליה | [pitfalls-he.md](pitfalls-he.md), באותו PR שמתקן אותה | - |
