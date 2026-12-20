import io
import os
import re
import unittest
from pathlib import Path

import pypdfium2

from parse_pdf import PdfError, extract_pdf, page_count


def compact(value):
    return re.sub(r"\s+", "", value)


class InvalidPdfTests(unittest.TestCase):
    def test_malformed_pdf_fails_before_model_loading(self):
        with self.assertRaises(PdfError) as result:
            extract_pdf(b"%PDF-1.7\ninvalid PDF", max_pages=20, threads=2)
        self.assertEqual(result.exception.code, "invalid")

    def test_preflight_accepts_more_than_twenty_pages_without_an_operator_limit(self):
        output = io.BytesIO()
        with pypdfium2.PdfDocument.new() as document:
            for _ in range(21):
                document.new_page(595, 842).close()
            document.save(output)
        self.assertEqual(page_count(output.getvalue(), None), 21)


@unittest.skipUnless(os.environ.get("ADAPTIVE_PDF_TEST_FIXTURES"), "needs the PDF verification fixtures")
class PdfFixtureTests(unittest.TestCase):
    def parse_fixture(self, name, max_pages=20):
        path = Path(os.environ["ADAPTIVE_PDF_TEST_FIXTURES"]) / name
        artifact_path = os.environ.get("ADAPTIVE_PDF_ARTIFACTS")
        return extract_pdf(
            path.read_bytes(), max_pages=max_pages, threads=2,
            artifacts_path=Path(artifact_path) if artifact_path else None,
        )

    def test_native_pdf_keeps_tables_and_tail_evidence(self):
        evidence = self.parse_fixture("rubric-native.pdf")
        lookup = {item["location"]: compact(item["content"]) for item in evidence}
        self.assertEqual(lookup["第 9 页 · 表 1 · 第 1 行"], "列1：评分项列2：条件列3：分值")
        self.assertEqual(lookup["第 10 页 · 表 2 · 第 1 行"], "列1：评分项列2：条件列3：分值")
        self.assertEqual(lookup["第 10 页 · 表 2 · 第 2 行"], "列1：单位疏漏列2：缺少百分号列3：-0.5分")
        self.assertTrue(any(
            "金丝雀证据标记" in content and location.startswith("第 10 页")
            for location, content in lookup.items()
        ))

    def test_scanned_chinese_pdf_keeps_numbers_and_page_location(self):
        evidence = self.parse_fixture("rubric-scan.pdf")
        self.assertTrue(all(item["location"].startswith("第 1 页") for item in evidence))
        text = compact("".join(item["content"] for item in evidence))
        for expected in ("0.5分", "-1分", "2.5%", "采用口头说明可得0.75分"):
            self.assertIn(expected, text)

    def test_over_page_limit_rejects_the_entire_file(self):
        with self.assertRaises(PdfError) as result:
            self.parse_fixture("rubric-native.pdf", max_pages=9)
        self.assertEqual(result.exception.code, "pages")


if __name__ == "__main__":
    unittest.main()
