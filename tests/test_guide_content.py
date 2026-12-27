"""scripts/guide_content.py on a small generated inventory (issue #496)."""

import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import guide_content
from guide_content import content, literal, shade, verification

STEP_HEADER = ["גיליון", "מזהה צורה", "שורה", "עמודה", "סוג", "טקסט", "צורה", "צבע מילוי"]
STEP_HEADER += ["גורם אחראי לפי מקרא", "מסגרת אדומה", "סוג קישור", "יעד קישור", "מאקרו"]
STEP_HEADER += ["טקסט חלון קופץ", "קישור מהמאקרו", "נכנסים", "יוצאים", "סטטוס סיווג", "אישור מנש"]
PAY = "תשלום"
FINANCE = "תהליך באחריות החשבות או מחלקת כספים באגף"


def step(shape, row, kind, body, link=(None, None), popup=None):
    """The first 14 columns of a step row; workbook() adds the rest."""
    party = FINANCE if kind == "שלב" else None
    return [PAY, shape, row, 4, kind, body, "rect", "", party, None, *link, None, popup]


def workbook():
    book = Workbook()
    book.active.title = "גיליונות"
    book["גיליונות"].append(["גיליון", "מצב", "סוג", "צורות עם טקסט", "מחברים", "תמונות"])
    book["גיליונות"].append(["מסך פתיחה כפתורים", "גלוי", "תפריט", 1, 0, 0])
    book["גיליונות"].append([PAY, "גלוי", "תרשים זרימה", 3, 2, 0])
    book["גיליונות"].append(["רכישת טובין", "מוסתר", "תרשים זרימה", 1, 0, 0])
    menus = book.create_sheet("תפריטים")
    menus.append(["מסך", "שורה", "עמודה", "טקסט כפתור", "סוג יעד", "יעד"])
    menus.append(["מסך פתיחה כפתורים", 5, 2, "תשלום לספק", "מעבר לגיליון", PAY])
    legend = book.create_sheet("מקרא")
    legend.append(["צבע בקובץ", "מפתח צבע", "משמעות לפי המקרא", "צורות בצבע זה"])
    legend.append(["#ED7D31 (lum60000lum40000)", "", FINANCE, 2])
    steps = book.create_sheet("שלבים")
    steps.append(STEP_HEADER)
    rows = [
        step("2", 1, "נקודת כניסה", "ביצוע השרות"),
        step("4", 4, "שלב", "קבלת דרישת תשלום", ("SharePoint", "https://x.test/a")),
        step("8", 9, "סיום", "סיימת", ("מעבר לגיליון", "רכישת טובין"), popup="הסבר"),
        ["רכישת טובין", "1", 1, 1, "שלב", "איתור הפריט", "rect", "", None, None, None, None],
    ]
    statuses = ['הוכרע ע"י מנש', "לפי המקרא", "לא אומת", "לפי המקרא"]
    for row, status in zip(rows, statuses, strict=True):
        steps.append([*row, *[None] * (14 - len(row)), None, 0, 0, status, None])
    connectors = book.create_sheet("מעברים")
    connectors.append(
        [
            *["גיליון", "מזהה מחבר", "מזהה מקור", "טקסט מקור", "מזהה יעד", "טקסט יעד"],
            *["חץ", "חיבור", "סטטוס", "הצעת כיוון"],
        ]
    )
    connectors.append([PAY, "3", "2", "", "4", "", "כן", "מחובר", "חולץ מהקובץ", None])
    # A line without an arrowhead, stored bottom to top: it runs from the upper shape down.
    connectors.append([PAY, "9", "8", "", "4", "", "לא", "מחובר", "ברירת מחדל שאושרה", None])
    connectors.append([PAY, "10", "4", "", None, "", "כן", "קצה לא מחובר", "לא אומת", None])
    links = book.create_sheet("קישורים")
    links.append(["גיליון", "מזהה צורה", "טקסט צורה", "מקור", "סוג", "כתובת", "נבדק שפעיל"])
    links.append([PAY, "4", "", "קישור על צורה", "SharePoint", "https://x.test/a", "לא נבדק"])
    links.append([PAY, "4", "", "קישור על תמונה", "חיצוני אחר", "https://x.test/b", "לא נבדק"])
    amounts = book.create_sheet("סכומים")
    amounts.append(["גיליון", "מזהה צורה", "מקור", "סכום כלשונו", "הקשר"])
    amounts.append([PAY, "4", "טקסט צורה", '450 ש"ח', ""])
    documents = book.create_sheet("מסמכים לפתיחת ספק")
    documents.append(["סוג אישור", "עוסק מורשה", 'עוסק פטור ממע"מ', "עמותה"])
    documents.append(["רישיון עסק", "נדרש", "נדרש", None])
    return book


class GuideContentTest(unittest.TestCase):
    def setUp(self):
        self.data = content(workbook())

    def test_shade_applies_the_legend_tint(self):
        self.assertEqual(shade("#ED7D31 (lum60000lum40000)"), "#F4B183")
        self.assertEqual(shade("#70AD47 (lum50000)"), "#385723")
        self.assertEqual(shade("#5B9BD5"), "#5B9BD5")

    def test_verification_maps_the_inventory_statuses(self):
        self.assertEqual(verification("לפי המקרא"), "extracted")
        self.assertEqual(verification("ברירת מחדל שאושרה (מלמעלה למטה)"), "decided")
        self.assertEqual(verification("לא אומת (אותה שורה)"), "unverified")

    def test_processes_skip_menus_and_keep_the_hidden_sheet(self):
        titles = [(p["title"], p["hidden"]) for p in self.data["processes"]]
        self.assertEqual(titles, [(PAY, False), ("רכישת טובין", True)])

    def test_menu_has_its_buttons_and_the_hidden_sheet_as_a_tab(self):
        menu = [(m["menu"], m["label"], m.get("process_id")) for m in self.data["menu"]]
        self.assertEqual(menu, [("home", "תשלום לספק", 1), ("tab", "רכישת טובין", 2)])

    def test_steps_keep_text_party_amount_and_status(self):
        first, second, end = self.data["steps"][:3]
        self.assertEqual((first["kind"], first["verification"]), ("entry", "decided"))
        self.assertEqual((second["party_id"], second["has_amount"]), (1, True))
        self.assertEqual(
            (end["kind"], end["popup"], end["verification"]), ("end", "הסבר", "unverified")
        )

    def test_lines_without_arrows_run_downwards(self):
        moves = [(t["from"], t["to"], t["verification"]) for t in self.data["transitions"]]
        self.assertEqual(moves, [(1, 2, "extracted"), (2, 3, "decided"), (2, None, "unverified")])

    def test_links_keep_shape_urls_and_process_moves_only(self):
        links = [
            (k["step_id"], k["kind"], k.get("url"), k.get("process_id")) for k in self.data["links"]
        ]
        self.assertEqual(
            links, [(2, "document", "https://x.test/a", None), (3, "process", None, 2)]
        )

    def test_supplier_documents_by_kind(self):
        self.assertEqual(self.data["documents"][0]["needs"], [True, True, False])

    def test_literal_quotes_sql(self):
        self.assertEqual(literal("חשכ\"ל ו'"), "'חשכ\"ל ו'''")
        self.assertEqual([literal(None), literal(True), literal(3)], ["null", "true", "3"])

    def test_main_writes_the_migration(self):
        with tempfile.TemporaryDirectory() as folder:
            source, target = Path(folder, "in.xlsx"), Path(folder, "out.sql")
            workbook().save(source)
            with unittest.mock.patch("builtins.print"):
                self.assertEqual(guide_content.main([str(source), str(target)]), 0)
            sql = target.read_text(encoding="utf-8")
        self.assertIn("insert into public.guide_steps", sql)
        self.assertIn("'קבלת דרישת תשלום'", sql)


if __name__ == "__main__":
    unittest.main()
