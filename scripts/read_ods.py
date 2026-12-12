#!/usr/bin/env python3
import argparse
import json
import re
from pathlib import Path
from typing import List

from odf import teletype
from odf.opendocument import load
from odf.table import Table


TABLE_ROW_QNAME = ("urn:oasis:names:tc:opendocument:xmlns:table:1.0", "table-row")
TABLE_CELL_QNAME = ("urn:oasis:names:tc:opendocument:xmlns:table:1.0", "table-cell")


CELL_REF_RE = re.compile(r"^([A-Z]+)(\d+)$")


def get_attr(node, name: str, default: str = "1") -> str:
    value = node.getAttribute(name)
    if value in (None, ""):
        return default
    return value


def cell_text(cell) -> str:
    parts = []
    for child in cell.childNodes:
        text = teletype.extractText(child)
        if text:
            parts.append(text)
    return "\n".join(part.strip() for part in parts if part and part.strip()).strip()


def expand_row(row) -> List[str]:
    values: List[str] = []
    for cell in row.childNodes:
        if getattr(cell, "qname", None) != TABLE_CELL_QNAME:
            continue
        repeated = int(get_attr(cell, "numbercolumnsrepeated", "1"))
        text = cell_text(cell)
        for _ in range(repeated):
            values.append(text)
    while values and values[-1] == "":
        values.pop()
    return values


def expand_sheet(sheet: Table) -> List[List[str]]:
    rows: List[List[str]] = []
    max_columns = 0
    for row in sheet.childNodes:
        if getattr(row, "qname", None) != TABLE_ROW_QNAME:
            continue
        repeated = int(get_attr(row, "numberrowsrepeated", "1"))
        values = expand_row(row)
        max_columns = max(max_columns, len(values))
        for _ in range(repeated):
            rows.append(values.copy())
    for row in rows:
        if len(row) < max_columns:
            row.extend([""] * (max_columns - len(row)))
    while rows and not any(cell.strip() for cell in rows[-1]):
        rows.pop()
    return rows


def col_to_index(col_ref: str) -> int:
    total = 0
    for char in col_ref:
        total = total * 26 + (ord(char) - ord("A") + 1)
    return total - 1


def parse_cell_ref(cell_ref: str) -> tuple[int, int]:
    match = CELL_REF_RE.match(cell_ref.upper())
    if not match:
        raise ValueError(f"Invalid cell reference: {cell_ref}")
    col_ref, row_ref = match.groups()
    return int(row_ref) - 1, col_to_index(col_ref)


def build_named_values(rows: List[List[str]]) -> dict:
    named = {}
    for row in rows:
        non_empty = [(idx, value.strip()) for idx, value in enumerate(row) if str(value).strip()]
        if len(non_empty) < 2:
            continue
        for pair_index in range(0, len(non_empty) - 1, 2):
            key = non_empty[pair_index][1]
            value = non_empty[pair_index + 1][1]
            if key and value and key not in named:
                named[key] = value
    return named


def main() -> None:
    parser = argparse.ArgumentParser(description="Read an ODS file into structured JSON.")
    parser.add_argument("ods_path", help="Path to the .ods file")
    parser.add_argument("--sheet", help="Optional sheet name")
    parser.add_argument("--cell", action="append", default=[], help="Cell refs to extract, such as A1 or C12")
    args = parser.parse_args()

    ods_path = Path(args.ods_path).expanduser().resolve()
    if not ods_path.exists():
        raise SystemExit(f"ODS file not found: {ods_path}")
    document = load(str(ods_path))
    tables = document.spreadsheet.getElementsByType(Table)

    sheets = []
    for table in tables:
        name = table.getAttribute("name") or "Sheet"
        rows = expand_sheet(table)
        sheets.append(
            {
                "name": name,
                "rowCount": len(rows),
                "columnCount": max((len(row) for row in rows), default=0),
                "rows": rows,
                "namedValues": build_named_values(rows),
            }
        )

    if args.sheet:
        sheets = [sheet for sheet in sheets if sheet["name"] == args.sheet]
        if not sheets:
            raise SystemExit(f'Sheet "{args.sheet}" not found in {ods_path}')

    selected_sheet = sheets[0] if sheets else {"rows": []}
    requested_cells = {}
    for cell_ref in args.cell:
        row_index, col_index = parse_cell_ref(cell_ref)
        value = ""
        if row_index < len(selected_sheet["rows"]) and col_index < len(selected_sheet["rows"][row_index]):
            value = selected_sheet["rows"][row_index][col_index]
        requested_cells[cell_ref.upper()] = value

    payload = {
        "file": str(ods_path),
        "sheetCount": len(sheets),
        "sheets": sheets,
        "requestedCells": requested_cells,
    }
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == "__main__":
    main()
