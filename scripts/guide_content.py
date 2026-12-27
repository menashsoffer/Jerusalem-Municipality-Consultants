"""Turn the "חשבות בקליק" inventory workbook into the seed migration of the procurement guide.

Run: python3 scripts/guide_content.py <inventory.xlsx> <output.sql>

The inventory ("מלאי הכלי המחשובי.xlsx") is the checked, automatic extraction of the Excel tool
"הכלי המחשובי" of 19.3.2023 (issue #496). Every text, link and popup is copied as it is: this
script only maps sheets to rows, and never writes content of its own. Connector direction and
verification follow the inventory's own columns.
"""

import argparse
import colorsys
import sys
from pathlib import Path

from openpyxl import load_workbook

MENUS = {
    "מסך פתיחה כפתורים": "home",
    "התקשרות עם שאר ספקים": "other-suppliers",
    "יועץ מומחה": "expert-consultant",
}
END_SHEET = "גיליון1"
HIDDEN_TAB = "רכישת טובין"
STEP_KINDS = {
    "שלב": "step",
    "סבב חתימות": "signatures",
    "מדרגת סכום": "amount_tier",
    "מסמך ייחוס": "reference",
    "נקודת כניסה": "entry",
    "סיום": "end",
    "לחצן הסבר": "note",
    "כותרת": "title",
}
LINK_KINDS = {
    "SharePoint": "document",
    "מערכת פנימית ברשת העירייה": "internal",
    "פורטל עירוני": "portal",
    "חיצוני אחר": "external",
}
STEP_COLUMNS = [
    "id",
    "process_id",
    "source_shape",
    "source_row",
    "source_col",
    "kind",
    "body",
    "party_id",
    "popup",
    "has_amount",
    "verification",
]
DECIDED = ("הוכרע", "ברירת מחדל שאושרה")


def text(value):
    return "" if value is None else str(value).strip()


def sheet(workbook, name):
    """The rows of a sheet as dicts keyed by its header row."""
    rows = list(workbook[name].iter_rows(values_only=True))
    header = [text(cell) for cell in rows[0]]
    return [
        dict(zip(header, row, strict=False))
        for row in rows[1:]
        if any(cell is not None for cell in row)
    ]


def verification(status):
    status = text(status)
    if status.startswith("לא אומת"):
        return "unverified"
    return "decided" if status.startswith(DECIDED) else "extracted"


def processes(sheets):
    """Flow sheets in workbook order, the hidden one included; menus and the end screen are not."""
    flows = [row["גיליון"] for row in sheets if row["סוג"] == "תרשים זרימה"]
    hidden = {row["גיליון"] for row in sheets if row["מצב"] == "מוסתר"}
    return [
        {"id": index, "title": name, "hidden": name in hidden}
        for index, name in enumerate(flows, start=1)
    ]


def shade(color):
    """The legend colour as shown: "#ED7D31 (lum60000lum40000)" is Excel's lumMod 60% and
    lumOff 40%, applied to the colour's lightness in HSL."""
    base, _, mods = color.partition(" ")
    numbers = [int(n) / 100000 for n in mods.strip("()").split("lum") if n]
    scale = numbers[0] if numbers else 1.0
    offset = numbers[1] if len(numbers) > 1 else 0.0
    hue, light, saturation = colorsys.rgb_to_hls(
        *(int(base[i : i + 2], 16) / 255 for i in (1, 3, 5))
    )
    rgb = colorsys.hls_to_rgb(hue, min(1.0, light * scale + offset), saturation)
    return "#" + "".join(f"{round(c * 255):02X}" for c in rgb)


def parties(legend):
    return [
        {"id": index, "name": text(row["משמעות לפי המקרא"]), "color": shade(text(row["צבע בקובץ"]))}
        for index, row in enumerate(legend, start=1)
    ]


def menu_target(row, process_ids):
    target = text(row["יעד"])
    if text(row["סוג יעד"]) != "מעבר לגיליון":
        return {"url": target}
    if target in MENUS:
        return {"menu_target": MENUS[target]}
    return {"process_id": process_ids[target]}


def menu_items(menus, process_ids):
    order = list(MENUS)
    ordered = sorted(menus, key=lambda r: (order.index(r["מסך"]), r["שורה"], r["עמודה"]))
    items = [
        {
            "menu": MENUS[row["מסך"]],
            "label": text(row["טקסט כפתור"]),
            **menu_target(row, process_ids),
        }
        for row in ordered
    ]
    items.append({"menu": "tab", "label": HIDDEN_TAB, "process_id": process_ids[HIDDEN_TAB]})
    return [{"id": index, "sort": index, **item} for index, item in enumerate(items, start=1)]


def subtitles(steps):
    return {row["גיליון"]: text(row["טקסט"]) for row in steps if row["סוג"] == "כותרת"}


def step_rows(steps, process_ids, party_ids, amount_shapes):
    rows = []
    for row in steps:
        kind = STEP_KINDS.get(row["סוג"])
        if kind is None or row["גיליון"] not in process_ids:
            continue
        key = (row["גיליון"], text(row["מזהה צורה"]))
        rows.append(
            {
                "id": len(rows) + 1,
                "process_id": process_ids[row["גיליון"]],
                "shape": key[1],
                "row": row["שורה"],
                "col": row["עמודה"],
                "kind": kind,
                "body": text(row["טקסט"]),
                "party_id": party_ids.get(text(row["גורם אחראי לפי מקרא"])),
                "popup": text(row["טקסט חלון קופץ"]) or None,
                "has_amount": key in amount_shapes,
                "verification": verification(row["סטטוס סיווג"]),
            }
        )
    return rows


def step_index(steps):
    """(process id, shape id) to step id; a shape id the sheet repeats has no entry."""
    seen = {}
    for step in steps:
        key = (step["process_id"], step["shape"])
        seen[key] = None if key in seen else step["id"]
    return seen


def endpoints(row, rows_of):
    """From and to shape ids. A line without an arrowhead runs from the upper shape down."""
    source, target = text(row["מזהה מקור"]), text(row["מזהה יעד"])
    if not text(row["סטטוס"]).startswith("ברירת מחדל"):
        return source, target
    if rows_of.get(target, 0) < rows_of.get(source, 0):
        return target, source
    return source, target


def transition_rows(connectors, process_ids, steps):
    index = step_index(steps)
    rows_of = {(s["process_id"], s["shape"]): s["row"] for s in steps}
    rows = []
    for row in connectors:
        process = process_ids.get(row["גיליון"])
        if process is None:
            continue
        local = {shape: line for (pid, shape), line in rows_of.items() if pid == process}
        source, target = endpoints(row, local)
        ends = (index.get((process, source)), index.get((process, target)))
        rows.append(
            {
                "id": len(rows) + 1,
                "process_id": process,
                "from": ends[0],
                "to": ends[1],
                # An end on a picture or on no shape cannot be shown, so it is not verified.
                "verification": verification(row["סטטוס"]) if all(ends) else "unverified",
            }
        )
    return rows


def shape_links(links, process_ids, index):
    """URLs from shapes and from the macros of shapes. Links on a cell, on a picture, or in a
    macro no shape uses wait for a decision (spec, "קישור" table) and are left out."""
    rows = []
    for row in links:
        source = text(row["מקור"])
        if not (source == "קישור על צורה" or source.startswith("קישור מתוך מאקרו")):
            continue
        step = index.get((process_ids.get(row["גיליון"]), text(row["מזהה צורה"])))
        if step is not None:
            rows.append(
                {"step_id": step, "kind": LINK_KINDS[text(row["סוג"])], "url": text(row["כתובת"])}
            )
    return rows


def process_links(steps, process_ids, index):
    """Shapes that move to another flow sheet. Moves to a menu or to the end screen are not kept."""
    rows = []
    for row in steps:
        target = text(row["יעד קישור"])
        if text(row["סוג קישור"]) != "מעבר לגיליון" or target not in process_ids:
            continue
        step = index.get((process_ids.get(row["גיליון"]), text(row["מזהה צורה"])))
        if step is not None:
            rows.append({"step_id": step, "kind": "process", "process_id": process_ids[target]})
    return rows


def supplier_documents(table):
    columns = ("עוסק מורשה", 'עוסק פטור ממע"מ', "עמותה")
    return [
        {
            "id": index,
            "requirement": text(row["סוג אישור"]),
            "needs": [row[c] == "נדרש" for c in columns],
        }
        for index, row in enumerate(table, start=1)
    ]


def content(workbook):
    steps_sheet = sheet(workbook, "שלבים")
    found = processes(sheet(workbook, "גיליונות"))
    process_ids = {p["title"]: p["id"] for p in found}
    titles = subtitles(steps_sheet)
    for process in found:
        process["subtitle"] = titles.get(process["title"])
    legend = parties(sheet(workbook, "מקרא"))
    party_ids = {p["name"]: p["id"] for p in legend}
    amounts = {(r["גיליון"], text(r["מזהה צורה"])) for r in sheet(workbook, "סכומים")}
    steps = step_rows(steps_sheet, process_ids, party_ids, amounts)
    index = step_index(steps)
    links = shape_links(sheet(workbook, "קישורים"), process_ids, index)
    links += process_links(steps_sheet, process_ids, index)
    return {
        "parties": legend,
        "processes": found,
        "menu": menu_items(sheet(workbook, "תפריטים"), process_ids),
        "steps": steps,
        "transitions": transition_rows(sheet(workbook, "מעברים"), process_ids, steps),
        "links": [{"id": i, **link} for i, link in enumerate(links, start=1)],
        "documents": supplier_documents(sheet(workbook, "מסמכים לפתיחת ספק")),
    }


def literal(value):
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    return "'" + str(value).replace("'", "''") + "'"


def insert(table, columns, rows):
    values = ",\n".join("  (" + ", ".join(literal(v) for v in row) + ")" for row in rows)
    return f"insert into public.{table} ({', '.join(columns)}) values\n{values};\n"


def statements(data):
    return [
        insert(
            "guide_parties",
            ["id", "name", "color"],
            [(p["id"], p["name"], p["color"]) for p in data["parties"]],
        ),
        insert(
            "guide_processes",
            ["id", "title", "subtitle", "hidden_in_source"],
            [(p["id"], p["title"], p["subtitle"], p["hidden"]) for p in data["processes"]],
        ),
        insert(
            "guide_menu_items",
            ["id", "menu", "label", "sort", "process_id", "target_menu", "url"],
            [
                (
                    m["id"],
                    m["menu"],
                    m["label"],
                    m["sort"],
                    m.get("process_id"),
                    m.get("menu_target"),
                    m.get("url"),
                )
                for m in data["menu"]
            ],
        ),
        insert(
            "guide_steps",
            STEP_COLUMNS,
            [tuple(s.values()) for s in data["steps"]],
        ),
        insert(
            "guide_transitions",
            ["id", "process_id", "from_step", "to_step", "verification"],
            [tuple(t.values()) for t in data["transitions"]],
        ),
        insert(
            "guide_links",
            ["id", "step_id", "kind", "url", "target_process_id"],
            [
                (k["id"], k["step_id"], k["kind"], k.get("url"), k.get("process_id"))
                for k in data["links"]
            ],
        ),
        insert(
            "guide_supplier_documents",
            ["id", "requirement", "licensed_dealer", "exempt_dealer", "nonprofit"],
            [(d["id"], d["requirement"], *d["needs"]) for d in data["documents"]],
        ),
    ]


HEADER = """-- Content of the procurement guide (issue #496), generated by scripts/guide_content.py
-- from "מלאי הכלי המחשובי.xlsx", the extraction of "הכלי המחשובי" of 19.3.2023.
-- Do not edit by hand: change the inventory and generate again.
-- Amounts and links were not checked against today.

"""


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("workbook", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args(argv)
    data = content(load_workbook(args.workbook, read_only=True))
    args.output.write_text(HEADER + "\n".join(statements(data)), encoding="utf-8")
    counts = {key: len(rows) for key, rows in data.items()}
    print(counts)
    return 0


if __name__ == "__main__":
    sys.exit(main())
