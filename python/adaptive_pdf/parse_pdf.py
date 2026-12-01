"""Extract page- and table-anchored evidence from one PDF on stdin."""

import argparse
import io
import json
import math
import sys
from collections import Counter, defaultdict
from contextlib import redirect_stdout
from pathlib import Path

import pypdfium2
import pypdfium2.raw as pdfium


OCR_SCALE = 3
MAX_RENDER_PIXELS = 24_000_000
MAX_PAGE_EDGE_PT = 4096


class PdfError(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def page_count(pdf_bytes, max_pages):
    try:
        with pypdfium2.PdfDocument(pdf_bytes) as source:
            count = len(source)
            if not count:
                raise PdfError("invalid")
            if max_pages is not None and count > max_pages:
                raise PdfError("pages")
            for index in range(count):
                width, height = source.get_page_size(index)
                if (
                    not all(math.isfinite(size) and 0 < size <= MAX_PAGE_EDGE_PT for size in (width, height))
                    or math.ceil(width * OCR_SCALE) * math.ceil(height * OCR_SCALE) > MAX_RENDER_PIXELS
                ):
                    raise PdfError("dimensions")
            return count
    except pypdfium2.PdfiumError as error:
        code = "encrypted" if error.err_code == pdfium.FPDF_ERR_PASSWORD else "invalid"
        raise PdfError(code) from error


def page_label(pages):
    return "、".join(f"第 {page} 页" for page in pages)


def table_evidence(table, location):
    rows = defaultdict(list)
    for cell in sorted(table.data.table_cells, key=lambda cell: (cell.start_row_offset_idx, cell.start_col_offset_idx)):
        content = cell.text.strip()
        if not content:
            continue
        first = cell.start_col_offset_idx + 1
        last = cell.end_col_offset_idx
        column = f"{first}–{last}" if last > first else str(first)
        rows[cell.start_row_offset_idx + 1].append(f"列 {column}：{content}")
    for row, cells in rows.items():
        yield {"location": f"{location} · 第 {row} 行", "content": "\n".join(cells)}


def extract_pdf(pdf_bytes, *, threads, max_pages=None, artifacts_path=None):
    count = page_count(pdf_bytes, max_pages)

    from docling.datamodel.accelerator_options import AcceleratorOptions
    from docling.datamodel.base_models import ConversionStatus, DocumentStream, InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions, RapidOcrOptions, TableFormerMode
    from docling.document_converter import DocumentConverter, PdfFormatOption
    from docling_core.types.doc import TableItem, TextItem

    options = PdfPipelineOptions(
        artifacts_path=artifacts_path,
        accelerator_options=AcceleratorOptions(device="cpu", num_threads=threads),
        enable_remote_services=False,
        do_ocr=True,
        ocr_options=RapidOcrOptions(lang=["ch"], scale=OCR_SCALE, replace_broken_text_layer=True),
        do_table_structure=True,
    )
    options.table_structure_options.mode = TableFormerMode.ACCURATE
    converter = DocumentConverter(
        allowed_formats=[InputFormat.PDF],
        format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)},
    )
    result = converter.convert(
        DocumentStream(name="material.pdf", stream=io.BytesIO(pdf_bytes)),
        max_num_pages=max_pages if max_pages is not None else sys.maxsize,
        raises_on_error=False,
    )
    if result.status != ConversionStatus.SUCCESS:
        raise PdfError("partial")

    document = result.document
    expected_pages = set(range(1, count + 1))
    if set(document.pages) != expected_pages:
        raise PdfError("partial")

    evidence = []
    paragraphs = Counter()
    tables = 0
    for item, _level in document.iterate_items():
        if not isinstance(item, (TableItem, TextItem)):
            continue
        if isinstance(item, TextItem) and not item.text.strip():
            continue
        pages = tuple(sorted({provenance.page_no for provenance in item.prov}))
        if not pages or not set(pages).issubset(expected_pages):
            raise PdfError("partial")
        location = page_label(pages)
        if isinstance(item, TableItem):
            tables += 1
            evidence.extend(table_evidence(item, f"{location} · 表 {tables}"))
        else:
            paragraphs[pages] += 1
            evidence.append({"location": f"{location} · 第 {paragraphs[pages]} 段", "content": item.text.strip()})

    if not evidence:
        raise PdfError("empty")
    return evidence


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifacts-path", required=True, type=Path)
    parser.add_argument("--max-pages", type=int)
    parser.add_argument("--threads", required=True, type=int)
    args = parser.parse_args()
    try:
        with redirect_stdout(sys.stderr):
            evidence = extract_pdf(sys.stdin.buffer.read(), **vars(args))
        output = {"evidence": evidence}
    except PdfError as error:
        output = {"error": error.code}
    sys.stdout.buffer.write(json.dumps(output, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


if __name__ == "__main__":
    main()
