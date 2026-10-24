#!/usr/bin/env python3
"""Build the Vietnamese Lumiere Explorer guide from its Markdown source.

The script intentionally uses only the bundled ReportLab runtime and local
screenshots. It is kept small so the public PDF can be rebuilt without a
network dependency or a CMS.
"""

from __future__ import annotations

import argparse
import html
import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    Image,
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = ROOT / "docs" / "lumiere-explorer-guide.md"
DEFAULT_OUTPUT = ROOT / "apps" / "web" / "public" / "docs" / "lumiere-explorer-guide.pdf"
COVER_ART_PATH = ROOT / "docs" / "assets" / "lumiere-explorer" / "00-guide-cover.png"
BUNDLED_FONT_ROOT = Path("/Users/merlindumbledore/.cache/codex-runtimes/codex-primary-runtime/dependencies/native/libreoffice-headless/libreoffice/Contents/Resources/fonts/truetype")
REGULAR_FONT_PATH = BUNDLED_FONT_ROOT / "DejaVuSans.ttf"
BOLD_FONT_PATH = BUNDLED_FONT_ROOT / "DejaVuSans-Bold.ttf"
MONO_FONT_PATH = BUNDLED_FONT_ROOT / "DejaVuSansMono.ttf"
if not REGULAR_FONT_PATH.exists():
    REGULAR_FONT_PATH = Path("/System/Library/Fonts/Supplemental/Arial Unicode.ttf")
if not BOLD_FONT_PATH.exists():
    BOLD_FONT_PATH = Path("/System/Library/Fonts/Supplemental/Arial Bold.ttf")
if not MONO_FONT_PATH.exists():
    MONO_FONT_PATH = Path("/System/Library/Fonts/Supplemental/Andale Mono.ttf")


def register_fonts() -> None:
    if not REGULAR_FONT_PATH.exists() or not BOLD_FONT_PATH.exists() or not MONO_FONT_PATH.exists():
        raise RuntimeError("Không tìm thấy font macOS cần thiết để giữ dấu tiếng Việt trong PDF.")
    pdfmetrics.registerFont(TTFont("GuideRegular", str(REGULAR_FONT_PATH)))
    pdfmetrics.registerFont(TTFont("GuideBold", str(BOLD_FONT_PATH)))
    pdfmetrics.registerFont(TTFont("GuideMono", str(MONO_FONT_PATH)))


def inline_markup(value: str) -> str:
    escaped = html.escape(value, quote=False)
    escaped = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", escaped)
    escaped = re.sub(
        r"`(.+?)`",
        lambda match: f'<font name="{("GuideMono" if match.group(1).isascii() else "GuideRegular")}">{match.group(1)}</font>',
        escaped,
    )
    return escaped


def cell_markup(value: str) -> Paragraph:
    return Paragraph(inline_markup(value.strip()), styles()["table"])


def styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "body": ParagraphStyle(
            "GuideBody",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=9.8,
            leading=14.2,
            textColor=colors.HexColor("#20343b"),
            spaceAfter=5,
        ),
        "body-tight": ParagraphStyle(
            "GuideBodyTight",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=9.2,
            leading=13,
            textColor=colors.HexColor("#20343b"),
            spaceAfter=3,
        ),
        "title": ParagraphStyle(
            "GuideTitle",
            parent=base["Title"],
            fontName="GuideBold",
            fontSize=30,
            leading=35,
            textColor=colors.HexColor("#102c34"),
            alignment=TA_LEFT,
            spaceAfter=12,
        ),
        "subtitle": ParagraphStyle(
            "GuideSubtitle",
            parent=base["Heading2"],
            fontName="GuideRegular",
            fontSize=15,
            leading=20,
            textColor=colors.HexColor("#0c6ea8"),
            spaceAfter=16,
        ),
        "h2": ParagraphStyle(
            "GuideHeading2",
            parent=base["Heading2"],
            fontName="GuideBold",
            fontSize=17,
            leading=21,
            textColor=colors.HexColor("#102c34"),
            spaceBefore=8,
            spaceAfter=8,
            keepWithNext=1,
        ),
        "h3": ParagraphStyle(
            "GuideHeading3",
            parent=base["Heading3"],
            fontName="GuideBold",
            fontSize=11.5,
            leading=15,
            textColor=colors.HexColor("#0c6ea8"),
            spaceBefore=6,
            spaceAfter=5,
            keepWithNext=1,
        ),
        "caption": ParagraphStyle(
            "GuideCaption",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=8,
            leading=10.5,
            textColor=colors.HexColor("#58747c"),
            alignment=TA_CENTER,
            spaceBefore=3,
            spaceAfter=10,
        ),
        "quote": ParagraphStyle(
            "GuideQuote",
            parent=base["BodyText"],
            fontName="GuideBold",
            fontSize=10.5,
            leading=15,
            leftIndent=12,
            borderPadding=8,
            borderColor=colors.HexColor("#8fc6e5"),
            borderWidth=0.7,
            borderLeft=True,
            textColor=colors.HexColor("#064b7e"),
            spaceBefore=5,
            spaceAfter=8,
        ),
        "bullet": ParagraphStyle(
            "GuideBullet",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=9.6,
            leading=13.6,
            leftIndent=13,
            firstLineIndent=-9,
            textColor=colors.HexColor("#20343b"),
            spaceAfter=3,
        ),
        "table": ParagraphStyle(
            "GuideTable",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=7.8,
            leading=10.5,
            textColor=colors.HexColor("#20343b"),
        ),
        "table-header": ParagraphStyle(
            "GuideTableHeader",
            parent=base["BodyText"],
            fontName="GuideBold",
            fontSize=7.8,
            leading=10.5,
            textColor=colors.white,
        ),
        "cover-label": ParagraphStyle(
            "GuideCoverLabel",
            parent=base["BodyText"],
            fontName="GuideBold",
            fontSize=8.5,
            leading=11,
            textColor=colors.white,
            alignment=TA_CENTER,
        ),
        "cover-note": ParagraphStyle(
            "GuideCoverNote",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=9.5,
            leading=13.5,
            textColor=colors.HexColor("#58747c"),
            spaceAfter=6,
        ),
        "cover-roadmap": ParagraphStyle(
            "GuideCoverRoadmap",
            parent=base["BodyText"],
            fontName="GuideRegular",
            fontSize=8.2,
            leading=10.6,
            textColor=colors.HexColor("#20343b"),
        ),
    }


def parse_table(lines: list[str], index: int, output: list) -> int:
    if index + 1 >= len(lines) or not lines[index].lstrip().startswith("|"):
        return index
    if not re.match(r"^\s*\|?\s*:?-{3,}", lines[index + 1]):
        return index

    rows: list[list[Paragraph]] = []
    header = [cell_markup(cell) for cell in lines[index].strip().strip("|").split("|")]
    header = [Paragraph(cell.text, styles()["table-header"]) for cell in header]
    rows.append(header)
    cursor = index + 2
    while cursor < len(lines) and lines[cursor].lstrip().startswith("|"):
        cells = lines[cursor].strip().strip("|").split("|")
        rows.append([cell_markup(cell) for cell in cells])
        cursor += 1

    table = Table(rows, colWidths=[92 * mm, 72 * mm], repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0c6ea8")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#eff7f7")),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#b9def1")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    output.append(table)
    output.append(Spacer(1, 5))
    return cursor


def add_image(source: Path, relative_path: str) -> Image:
    image_path = (source.parent / relative_path).resolve()
    if not image_path.exists():
        raise FileNotFoundError(f"Thiếu screenshot: {image_path}")
    image = Image(str(image_path))
    max_width = 165 * mm
    max_height = 95 * mm
    scale = min(max_width / image.imageWidth, max_height / image.imageHeight, 1)
    image.drawWidth = image.imageWidth * scale
    image.drawHeight = image.imageHeight * scale
    image.hAlign = "CENTER"
    return image


def parse_markdown(source: Path) -> list:
    lines = source.read_text(encoding="utf-8").splitlines()
    output: list = []
    cursor = 0
    # The cover carries the document title and metadata. Start the body at the
    # first explanatory paragraph so the Markdown remains the single editable source.
    while cursor < len(lines) and not lines[cursor].startswith("Lumiere Explorer là"):
        cursor += 1

    # Let ReportLab place sections naturally, except for the final roadmap. It
    # is a standalone closing section, so keeping its heading, bullets and
    # raster visual together makes the PDF easier to scan.
    page_break_titles: set[str] = {"15. Roadmap và phạm vi mở rộng"}
    while cursor < len(lines):
        line = lines[cursor].strip()
        if not line:
            cursor += 1
            continue

        table_cursor = parse_table(lines, cursor, output)
        if table_cursor != cursor:
            cursor = table_cursor
            continue

        heading = re.match(r"^(#{2,3})\s+(.+)$", line)
        if heading:
            heading_text = heading.group(2).strip()
            if heading_text in page_break_titles:
                output.append(PageBreak())
            style = styles()["h2" if len(heading.group(1)) == 2 else "h3"]
            output.append(Paragraph(inline_markup(heading_text), style))
            cursor += 1
            continue

        image_match = re.match(r"^!\[[^]]*\]\(([^)]+)\)$", line)
        if image_match:
            image_items: list = [add_image(source, image_match.group(1))]
            cursor += 1
            if cursor < len(lines) and lines[cursor].strip().startswith("*") and lines[cursor].strip().endswith("*"):
                caption = lines[cursor].strip().strip("*")
                image_items.append(Paragraph(inline_markup(caption), styles()["caption"]))
                cursor += 1
            output.append(KeepTogether(image_items))
            continue

        if line.startswith(">"):
            quote_lines = []
            while cursor < len(lines) and lines[cursor].strip().startswith(">"):
                quote_lines.append(lines[cursor].strip()[1:].strip())
                cursor += 1
            output.append(Paragraph(inline_markup(" ".join(quote_lines)), styles()["quote"]))
            continue

        if re.match(r"^(?:[-*]|\d+\.)\s+", line):
            while cursor < len(lines):
                item = lines[cursor].strip()
                match = re.match(r"^(?:[-*]|\d+\.)\s+(.+)$", item)
                if not match:
                    break
                output.append(Paragraph("• " + inline_markup(match.group(1)), styles()["bullet"]))
                cursor += 1
            continue

        paragraph_lines = [line]
        cursor += 1
        while cursor < len(lines):
            next_line = lines[cursor].strip()
            if not next_line or next_line.startswith("#") or next_line.startswith("!") or next_line.startswith(">") or re.match(r"^(?:[-*]|\d+\.)\s+", next_line) or next_line.startswith("|"):
                break
            paragraph_lines.append(next_line)
            cursor += 1
        paragraph = " ".join(paragraph_lines)
        if paragraph.startswith("*") and paragraph.endswith("*"):
            output.append(Paragraph(f"<i>{inline_markup(paragraph.strip('*'))}</i>", styles()["caption"]))
        else:
            output.append(Paragraph(inline_markup(paragraph), styles()["body"]))

    return output


def cover_story() -> list:
    if not COVER_ART_PATH.exists():
        raise FileNotFoundError(f"Thiếu cover PNG cho tài liệu: {COVER_ART_PATH}")

    # The cover artwork is a finished raster image, including its typography.
    # The first-page callback places it edge-to-edge so the PDF does not add a
    # second, mismatched text cover around the generated artwork.
    return [Spacer(1, 1 * mm), PageBreak()]


def draw_footer(canvas, document) -> None:
    if document.page == 1:
        canvas.drawImage(
            str(COVER_ART_PATH),
            0,
            0,
            width=A4[0],
            height=A4[1],
            preserveAspectRatio=False,
            mask="auto",
        )
        return

    canvas.saveState()
    width, _ = A4
    canvas.setStrokeColor(colors.HexColor("#c8dfe1"))
    canvas.setLineWidth(0.5)
    canvas.line(document.leftMargin, 15 * mm, width - document.rightMargin, 15 * mm)
    canvas.setFont("GuideRegular", 7.5)
    canvas.setFillColor(colors.HexColor("#71838d"))
    canvas.drawString(document.leftMargin, 9 * mm, "Lumiere Explorer · Hướng dẫn sử dụng")
    canvas.drawRightString(width - document.rightMargin, 9 * mm, f"Trang {document.page}")
    canvas.restoreState()


def build(source: Path, output: Path) -> None:
    register_fonts()
    output.parent.mkdir(parents=True, exist_ok=True)
    document = SimpleDocTemplate(
        str(output),
        pagesize=A4,
        rightMargin=22 * mm,
        leftMargin=22 * mm,
        topMargin=18 * mm,
        bottomMargin=22 * mm,
        title="Lumiere Explorer - Giới thiệu và hướng dẫn sử dụng",
        author="Lumiere Explorer",
        subject="Lumiere Explorer",
    )
    story = cover_story() + parse_markdown(source)
    document.build(story, onFirstPage=draw_footer, onLaterPages=draw_footer)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    build(args.source.resolve(), args.output.resolve())
    print(args.output.resolve())


if __name__ == "__main__":
    main()
