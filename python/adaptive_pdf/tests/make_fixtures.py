"""Generate the two synthetic PDF fixtures for the real-parser tests."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import registerFont
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas


def write_line(canvas, y, text):
    canvas.setFont("CJK", 11)
    canvas.drawString(46, y, text)


def write_table(canvas, rows):
    xs = [46, 214, 386, 543]
    y = 738
    canvas.grid(xs, [y - 28 * index for index in range(len(rows) + 1)])
    for index, row in enumerate(rows):
        for x, value in zip(xs, row):
            canvas.setFont("CJK", 11)
            canvas.drawString(x + 7, y - 28 * index - 18, value)


def native_pdf(path):
    canvas = Canvas(str(path), invariant=1)
    for page in range(1, 9):
        write_line(canvas, 785, f"第 {page} 页  课堂评分材料")
        for line in range(38):
            write_line(
                canvas, 761 - line * 18,
                f"第{page}页第{line:02d}行：示例与练习用于记录本节课程的背景、课堂观察、学生表述与老师点评。",
            )
        canvas.showPage()

    header = ["评分项", "条件", "分值"]
    write_line(canvas, 785, "第 9 页  评分表（上）")
    write_table(canvas, [header, ["结论正确", "完整作答", "2 分"], ["给出例子", "例子可核对", "1 分"]])
    canvas.showPage()
    write_line(canvas, 785, "第 10 页  附录：评分表（续）")
    write_table(canvas, [header, ["单位疏漏", "缺少百分号", "-0.5 分"], ["例外修订", "合理替代证据", "0.75 分"]])
    write_line(canvas, 595, "附录例外：临场手写替代证据最高 0.75 分。")
    write_line(canvas, 568, "末页证据：金丝雀证据标记。")
    canvas.showPage()
    canvas.save()


def scanned_pdf(path, font_path):
    image = Image.new("RGB", (1650, 2300), "white")
    font = ImageFont.truetype(str(font_path), 64)
    draw = ImageDraw.Draw(image)
    lines = [
        "扫描评分规程", "缺少单位扣 0.5 分", "错误结论扣 1 分（-1 分）",
        "误差允许 2.5%", "附录例外：采用口头说明可得 0.75 分",
    ]
    for index, line in enumerate(lines):
        draw.text((129, 170 + index * 138), line, fill="black", font=font)
    canvas = Canvas(str(path), invariant=1)
    canvas.drawImage(ImageReader(image), 0, 0, width=595, height=842)
    canvas.showPage()
    canvas.save()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("font", type=Path)
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    registerFont(TTFont("CJK", str(args.font), subfontIndex=0))
    native_pdf(args.directory / "rubric-native.pdf")
    scanned_pdf(args.directory / "rubric-scan.pdf", args.font)


if __name__ == "__main__":
    main()
