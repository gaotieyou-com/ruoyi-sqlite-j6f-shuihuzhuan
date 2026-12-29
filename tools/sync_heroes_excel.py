#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
梁山人物数据与 Excel 互相同步工具。

默认用法（编辑完 Excel 后执行）：
    python tools/sync_heroes_excel.py
    作用：读取 data/heroes.xlsx 的 heroes 工作表，校验并生成 data/heroes.js。

反向导出（从当前 JS 重建 Excel 模板）：
    python tools/sync_heroes_excel.py --from-js --force

说明：微信小程序运行时不能直接 require 二进制 xlsx 文件，因此 heroes.js 是
小程序打包运行的镜像文件；维护数据时以 data/heroes.xlsx 为准。
"""

import argparse
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

try:
    from openpyxl import Workbook, load_workbook
    from openpyxl.comments import Comment
    from openpyxl.formatting.rule import ColorScaleRule
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.datavalidation import DataValidation
except ImportError as exc:
    sys.exit("缺少 openpyxl，请先执行：python -m pip install openpyxl\n原始错误：" + str(exc))


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = PROJECT_ROOT / "data"
JS_FILE = DATA_DIR / "heroes.js"
EXCEL_FILE = DATA_DIR / "heroes.xlsx"
BACKUP_DIR = PROJECT_ROOT / "tools" / "backups"
MAIN_SHEET_NAME = "heroes"

# 字段顺序即 Excel 列顺序；键名与 JS 对象属性保持完全一致。
FIELDS = [
    ("id", "编号", "整数", "唯一编号，建议与座次一致"),
    ("seat", "原著座次", "整数", "1–108，同步后按此列升序生成"),
    ("name", "姓名", "文本", "如：宋江、武松（请勿留空）"),
    ("nickname", "绰号", "文本", "如：呼保义、行者"),
    ("rank", "星号", "文本", "如：天魁星、天伤星"),
    ("category", "所属星宿组", "枚举文本", "tian = 三十六天罡；di = 七十二地煞（Excel 单元格有下拉）"),
    ("power", "武力参考值", "整数", "0–100，仅作趣味参考"),
    ("role", "作战分工", "文本", "如：马军、步军、水军、军师、后勤、情报"),
    ("title", "梁山职务", "文本", "如：梁山泊寨主、步军头领"),
    ("weapon", "惯用兵器", "文本", "如：戒刀、禅杖、无"),
    ("origin", "籍贯出身", "文本", "人物籍贯或上山前所在地"),
    ("personality", "性格特点", "文本", "四字或短语概括"),
    ("specialty", "拿手本领", "文本", "人物特长标签"),
    ("fate", "命运标签", "文本", "如：善终、战死沙场、功成身退"),
    ("ending", "最终结局", "文本", "人物最终归宿简述"),
    ("story", "人物小传", "多行文本", "人物生平与主要事迹概述"),
    ("avatar", "头像路径", "文本", "包内路径，如 /images/heroes/hero_1.jpg（页面实际由 heroService 统一补齐）"),
]

FIELD_NAMES = [item[0] for item in FIELDS]
FIELD_META = {item[0]: item for item in FIELDS}
NUMERIC_FIELDS = {"id", "seat", "power"}

THEME = {
    "red": "9E3328",
    "ink": "2E2A25",
    "paper": "FAF7F0",
    "paper_alt": "F3EEE4",
    "line": "D8CEBE",
    "muted": "7A7267",
    "white": "FFFFFF",
}


def read_js_records():
    """通过 Node 读取 CommonJS 数据，确保字符串与中文内容按原样解析。"""
    node_code = "const data = require(process.argv[1]); process.stdout.write(JSON.stringify(data));"
    completed = subprocess.run(
        ["node", "-e", node_code, str(JS_FILE)],
        check=True,
        capture_output=True,
    )
    records = json.loads(completed.stdout.decode("utf-8"))
    if not isinstance(records, list):
        raise ValueError("heroes.js 导出的不是数组。")
    return records


def normalize_value(field_name, raw_value):
    """把 Excel 单元格值转换为 JS 所需类型，同时保持文本原意。"""
    if field_name in NUMERIC_FIELDS:
        if raw_value is None or raw_value == "":
            raise ValueError(f"数值字段 {field_name} 不能为空，当前读到了空值。")
        if isinstance(raw_value, float) and not raw_value.is_integer():
            raise ValueError(f"{field_name} 必须是整数，当前值为：{raw_value}")
        try:
            return int(raw_value)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"{field_name} 不是有效整数：{raw_value}") from exc

    if raw_value is None:
        return ""
    value = str(raw_value)
    if field_name == "category":
        stripped = value.strip().lower()
        category_aliases = {
            "tian": "tian",
            "天罡": "tian",
            "三十六天罡": "tian",
            "di": "di",
            "地煞": "di",
            "七十二地煞": "di",
        }
        if stripped not in category_aliases:
            raise ValueError(f"category 只能填 tian 或 di（也兼容中文 天罡/地煞），当前为：{raw_value}")
        return category_aliases[stripped]
    return value


def read_excel_records(excel_path):
    if not excel_path.exists():
        raise FileNotFoundError(f"找不到 Excel 文件：{excel_path}")

    workbook = load_workbook(excel_path, data_only=False, read_only=False)
    try:
        if MAIN_SHEET_NAME not in workbook.sheetnames:
            raise ValueError(f"找不到名为“{MAIN_SHEET_NAME}”的工作表，请勿修改主表标签名称。")
        sheet = workbook[MAIN_SHEET_NAME]

        headers = []
        for col_idx in range(1, sheet.max_column + 1):
            cell_value = sheet.cell(row=1, column=col_idx).value
            headers.append(str(cell_value).strip() if cell_value is not None else None)

        missing_fields = [name for name in FIELD_NAMES if name not in headers]
        if missing_fields:
            raise ValueError("主表缺少必需表头列：" + "、".join(missing_fields))

        column_index_by_field = {name: headers.index(name) + 1 for name in FIELD_NAMES}
        records = []
        for row_idx in range(2, sheet.max_row + 1):
            # 仅按已知字段判断是否整行为空，忽略用户自行添加的备注列。
            row_values = {
                name: sheet.cell(row=row_idx, column=col_idx).value
                for name, col_idx in column_index_by_field.items()
            }
            if all(value is None or value == "" for value in row_values.values()):
                continue

            try:
                record = {
                    name: normalize_value(name, row_values[name])
                    for name in FIELD_NAMES
                }
            except ValueError as exc:
                raise ValueError(f"第 {row_idx} 行数据有误：{exc}") from exc

            if not str(record["name"]).strip():
                raise ValueError(f"第 {row_idx} 行 name（姓名）不能为空。")
            records.append(record)
    finally:
        workbook.close()

    if not records:
        raise ValueError("主表没有任何人物记录，已停止生成 heroes.js。")

    # 只校验程序稳定运行所需的主键唯一性；历史数据中已有的重名人物允许保留并给出提示。
    for key_name in ("id", "seat"):
        values = [record[key_name] for record in records]
        duplicates = sorted({value for value in values if values.count(value) > 1})
        if duplicates:
            raise ValueError(f"字段 {key_name} 存在重复值：{duplicates}，请先修正后再同步。")

    records.sort(key=lambda item: item["seat"])
    name_counts = {}
    for record in records:
        name_counts[record["name"]] = name_counts.get(record["name"], 0) + 1
    duplicate_names = sorted(name for name, count in name_counts.items() if count > 1)
    if duplicate_names:
        print("[提示] 当前表内仍存在同名记录（不影响同步）：" + "、".join(duplicate_names))

    return records


def backup_existing_js():
    if not JS_FILE.exists():
        return None
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    backup_path = BACKUP_DIR / f"heroes-{timestamp}.js"
    shutil.copy2(JS_FILE, backup_path)

    # 只保留最近 20 份自动备份，避免长期积累过多文件。
    backups = sorted(BACKUP_DIR.glob("heroes-*.js"), key=lambda p: p.stat().st_mtime, reverse=True)
    for old_backup in backups[20:]:
        old_backup.unlink(missing_ok=True)
    return backup_path


def write_js_records(records):
    backup_path = backup_existing_js()
    header_lines = [
        "/**",
        " * 本文件由 data/heroes.xlsx 自动生成，请勿直接手改数据。",
        " * 修改人物资料后请运行：python tools/sync_heroes_excel.py",
        " * （也可双击 tools/同步Excel到heroes_js.bat）",
        " *",
        " * 字段说明：id/seat 编号与座次；category tian=天罡、di=地煞；",
        " * rank 星号，name 姓名，nickname 绰号，power 武力参考值；",
        " * 其余字段分别为职司、职务、兵器、籍贯、性格、专长、结局、归宿、小传与头像路径。",
        " */",
        "",
        "const heroes = ",
    ]
    json_text = json.dumps(records, ensure_ascii=False, indent=2)
    content = "".join(header_lines) + json_text + ";\n\nmodule.exports = heroes;\n"

    temp_file = JS_FILE.with_suffix(".js.tmp")
    temp_file.write_text(content, encoding="utf-8", newline="\n")
    os.replace(temp_file, JS_FILE)
    return backup_path


def style_header_row(sheet, row_number, max_col):
    header_fill = PatternFill("solid", fgColor=THEME["red"])
    header_font = Font(name="微软雅黑", size=10, bold=True, color=THEME["white"])
    border_side = Side(style="thin", color=THEME["line"])
    for col_idx in range(1, max_col + 1):
        cell = sheet.cell(row=row_number, column=col_idx)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = Border(left=border_side, right=border_side, top=border_side, bottom=border_side)
    sheet.row_dimensions[row_number].height = 28


def create_excel_workbook(records, output_path):
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = MAIN_SHEET_NAME
    sheet.sheet_properties.tabColor = THEME["red"]
    sheet.freeze_panes = "D2"

    for col_idx, (field_name, chinese_label, _type_name, note) in enumerate(FIELDS, start=1):
        header_cell = sheet.cell(row=1, column=col_idx, value=field_name)
        header_cell.comment = Comment(f"{chinese_label}\n{note}", "梁山好汉图鉴")
    style_header_row(sheet, 1, len(FIELDS))

    thin_side = Side(style="thin", color=THEME["line"])
    data_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    paper_fill = PatternFill("solid", fgColor=THEME["paper"])
    alt_fill = PatternFill("solid", fgColor=THEME["paper_alt"])
    body_font = Font(name="微软雅黑", size=10, color=THEME["ink"])
    name_font = Font(name="微软雅黑", size=10, bold=True, color=THEME["ink"])

    wide_fields = {"title", "origin", "personality", "specialty", "fate", "ending", "story", "avatar"}
    center_fields = {"id", "seat", "power", "category"}

    for row_idx, record in enumerate(records, start=2):
        fill = paper_fill if row_idx % 2 == 0 else alt_fill
        for col_idx, field_name in enumerate(FIELD_NAMES, start=1):
            value = record.get(field_name, "")
            cell = sheet.cell(row=row_idx, column=col_idx, value=value)
            cell.font = name_font if field_name == "name" else body_font
            cell.fill = fill
            cell.border = data_border
            cell.alignment = Alignment(
                horizontal="center" if field_name in center_fields else "left",
                vertical="center",
                wrap_text=field_name in wide_fields,
            )
            if field_name in NUMERIC_FIELDS:
                cell.number_format = "0"
        sheet.row_dimensions[row_idx].height = 46

    last_row = len(records) + 1
    last_col_letter = get_column_letter(len(FIELDS))
    sheet.auto_filter.ref = f"A1:{last_col_letter}{last_row}"

    # category 下拉选择，减少手输代码出错。
    category_col = get_column_letter(FIELD_NAMES.index("category") + 1)
    category_validation = DataValidation(type="list", formula1='"tian,di"', allow_blank=False)
    category_validation.promptTitle = "所属星宿组"
    category_validation.prompt = "tian 表示三十六天罡；di 表示七十二地煞"
    category_validation.errorTitle = "取值不在允许范围"
    category_validation.error = "请选择 tian 或 di"
    category_validation.showInputMessage = True
    category_validation.showErrorMessage = True
    sheet.add_data_validation(category_validation)
    category_validation.add(f"{category_col}2:{category_col}1048576")

    # power 限定 0-100 的提示，采用警告而非硬拦截，便于临时编辑。
    power_col = get_column_letter(FIELD_NAMES.index("power") + 1)
    power_validation = DataValidation(
        type="whole", operator="between", formula1="0", formula2="100",
        allow_blank=False, errorStyle="warning",
    )
    power_validation.errorTitle = "武力值参考范围"
    power_validation.error = "建议填写 0 到 100 之间的整数"
    power_validation.showErrorMessage = True
    sheet.add_data_validation(power_validation)
    power_validation.add(f"{power_col}2:{power_col}{last_row}")

    # 武力列色阶辅助肉眼比较，不改变原始数值。
    sheet.conditional_formatting.add(
        f"{power_col}2:{power_col}{last_row}",
        ColorScaleRule(
            start_type="min", start_color="EFE6DA",
            mid_type="percentile", mid_value=50, mid_color="E4B7AA",
            end_type="max", end_color="9E3328",
        ),
    )

    column_widths = {
        "id": 7, "seat": 8, "name": 11, "nickname": 15, "rank": 12, "category": 12,
        "power": 10, "role": 11, "title": 25, "weapon": 16, "origin": 24,
        "personality": 15, "specialty": 18, "fate": 15, "ending": 26, "story": 62,
        "avatar": 34,
    }
    for col_idx, field_name in enumerate(FIELD_NAMES, start=1):
        sheet.column_dimensions[get_column_letter(col_idx)].width = column_widths[field_name]

    sheet.page_setup.orientation = sheet.ORIENTATION_LANDSCAPE
    sheet.page_setup.fitToWidth = 1
    sheet.sheet_properties.pageSetUpPr.fitToPage = True
    sheet.print_title_rows = "1:1"

    build_guide_sheet(workbook)
    workbook.properties.title = "梁山好汉图鉴人物数据"
    workbook.properties.subject = "heroes.js 的 Excel 维护源文件"
    workbook.properties.creator = "梁山好汉图鉴"

    temp_path = output_path.with_suffix(".tmp.xlsx")
    workbook.save(temp_path)
    os.replace(temp_path, output_path)


def build_guide_sheet(workbook):
    guide = workbook.create_sheet("字段说明")
    guide.sheet_properties.tabColor = THEME["ink"]
    guide.sheet_view.showGridLines = False

    guide.merge_cells("A1:D1")
    guide["A1"] = "heroes.js 数据维护说明"
    guide["A1"].font = Font(name="微软雅黑", size=15, bold=True, color=THEME["red"])
    guide["A1"].alignment = Alignment(vertical="center")
    guide.row_dimensions[1].height = 32

    guide.merge_cells("A2:D2")
    guide["A2"] = "日常维护只需修改 heroes 主表；修改第 1 行字段名、或删除必需列会导致同步失败。"
    guide["A2"].font = Font(name="微软雅黑", size=10, color=THEME["ink"])
    guide["A2"].alignment = Alignment(wrap_text=True, vertical="center")
    guide.row_dimensions[2].height = 28

    guide.merge_cells("A3:D3")
    guide["A3"] = "修改后保存 Excel，再双击 tools/同步Excel到heroes_js.bat，即可校验并生成小程序运行用的 data/heroes.js。"
    guide["A3"].font = Font(name="微软雅黑", size=10, bold=True, color=THEME["red"])
    guide["A3"].fill = PatternFill("solid", fgColor="F4E7E1")
    guide["A3"].alignment = Alignment(wrap_text=True, vertical="center")
    guide.row_dimensions[3].height = 32

    guide_headers = ["字段名（请勿改）", "中文含义", "数据类型", "填写说明"]
    for col_idx, title in enumerate(guide_headers, start=1):
        guide.cell(row=5, column=col_idx, value=title)
    style_header_row(guide, 5, 4)

    thin_side = Side(style="thin", color=THEME["line"])
    border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    for row_idx, (field_name, chinese_label, type_name, note) in enumerate(FIELDS, start=6):
        values = [field_name, chinese_label, type_name, note]
        for col_idx, value in enumerate(values, start=1):
            cell = guide.cell(row=row_idx, column=col_idx, value=value)
            cell.font = Font(name="微软雅黑", size=10, color=THEME["ink"])
            cell.fill = PatternFill("solid", fgColor=THEME["paper"] if row_idx % 2 == 0 else THEME["paper_alt"])
            cell.border = border
            cell.alignment = Alignment(vertical="center", wrap_text=True)
        guide.row_dimensions[row_idx].height = 34

    guide.column_dimensions["A"].width = 22
    guide.column_dimensions["B"].width = 18
    guide.column_dimensions["C"].width = 16
    guide.column_dimensions["D"].width = 78
    guide.freeze_panes = "A6"


def main():
    parser = argparse.ArgumentParser(description="在 heroes.xlsx 与 heroes.js 之间同步人物数据")
    parser.add_argument("--from-js", action="store_true", help="从当前 heroes.js 生成/重建 heroes.xlsx")
    parser.add_argument("--force", action="store_true", help="允许 --from-js 覆盖已存在的 heroes.xlsx")
    args = parser.parse_args()

    try:
        if args.from_js:
            if EXCEL_FILE.exists() and not args.force:
                raise FileExistsError(f"{EXCEL_FILE} 已存在。若确认用 JS 覆盖 Excel，请追加 --force。")
            records = read_js_records()
            create_excel_workbook(records, EXCEL_FILE)
            print(f"[完成] 已从 heroes.js 导出 Excel：{EXCEL_FILE}（{len(records)} 条记录）")
            return 0

        records = read_excel_records(EXCEL_FILE)
        backup_path = write_js_records(records)
        print(f"[完成] 已根据 Excel 更新：{JS_FILE}（{len(records)} 条记录，按座次排序）")
        if backup_path:
            print(f"[备份] 旧版 heroes.js 已备份至：{backup_path}")
        return 0
    except Exception as exc:
        print(f"[失败] {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
