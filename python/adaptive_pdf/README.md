# InnoSkill PDF materials

The authenticated `POST /api/adaptive-materials/pdf` endpoint accepts a binary PDF. Docling extracts reading order and tables, and RapidOCR recognizes text in scanned regions with its Chinese model. Paragraphs carry physical PDF page numbers. Table evidence carries the page, table number, row, and column positions. The browser attaches the original filename to the evidence. Each parser process reads its PDF from stdin and returns evidence on stdout. The route keeps the raw PDF in memory for the request. The text becomes part of the draft when the teacher submits the creation turn.

## Provisioning

1. Create a Python 3.11 virtual environment for the parser. Install CPU PyTorch and the parser dependencies. [PyTorch install instructions](https://pytorch.org/get-started/locally/)

   ```sh
   python -m pip install --upgrade pip
   python -m pip install --extra-index-url https://download.pytorch.org/whl/cpu torch==2.15.0+cpu torchvision==0.29.2+cpu
   python -m pip install -r python/adaptive_pdf/requirements.txt
   ```

2. Fetch the model files at build or setup time. At runtime the parser uses local artifacts and disables remote model services. [Docling offline model setup](https://docling-project.github.io/docling/usage/advanced_options/#model-prefetching-and-offline-usage)

   ```sh
   docling-tools models download layout tableformer rapidocr \
     --rapidocr-backend-lang onnxruntime:ch -o /absolute/path/to/adaptive-pdf-models
   ```

3. Set the following environment variables on the API server before starting it. The executable, script, and model directory must be absolute paths readable in the server runtime. Omitting any of the three disables PDF extraction. Existing adaptive drafts can use a configured parser when `ADAPTIVE_CREATION_ENABLED` is off.

   | Environment variable | Value |
   | --- | --- |
   | `ADAPTIVE_PDF_PYTHON` | Virtual environment executable, such as `/opt/adaptive-pdf/venv/bin/python` or `C:/path/to/.venv/Scripts/python.exe` |
   | `ADAPTIVE_PDF_SCRIPT` | Absolute path to `parse_pdf.py` |
   | `ADAPTIVE_PDF_ARTIFACTS` | Absolute directory from the model download command |
   | `ADAPTIVE_PDF_THREADS` | CPU inference threads per process, default `2`, accepted range `1` to `16` |
   | `ADAPTIVE_PDF_TIMEOUT_MS` | Parser process deadline, default `50000`, accepted range `1` to `600000` |
   | `ADAPTIVE_PDF_MAX_PAGES` | Optional positive page count ceiling. By default the parser attempts every page. |
   | `ADAPTIVE_PDF_MAX_OUTPUT_BYTES` | Maximum bytes of extracted evidence JSON, default `524288`. Coordinate increases with the API `BODY_LIMIT` and downstream model capacity. |

The optional Dockerfile layers the parser onto an existing API image built from the same revision. It provisions the model files during the build. To build it locally from the repository root, use the tag of your API image as `SERVER_IMAGE`.

```sh
docker build -f educlaw-server/Dockerfile -t educlaw-server:adaptive-base .
docker build -f python/adaptive_pdf/Dockerfile \
  --build-arg SERVER_IMAGE=educlaw-server:adaptive-base \
  -t educlaw-server:adaptive-pdf .
```

Select that image for the API service when provisioning a PDF-enabled environment. Allow at least two vCPUs and start capacity validation with 4 GiB of memory headroom for a parser job. Provision disk space for the Python environment and about 700 MiB of model files. The child shares the server container's resource limits. Increase the container budget for the existing server workload as well. The parser extracts one upload at a time per API process and rejects concurrent parses with `429`. Set the gateway upstream read timeout above the parser deadline and allow at least 25 MiB on the upload route. Keep the route behind the existing authenticated gateway. [Kong Gateway timeouts](https://developer.konghq.com/gateway/entities/service/#gateway-service-timeouts)

The raw request limit of 25 MiB follows the existing direct upload safety bound. Each page is limited to 4096 points on either edge and 24 million pixels at OCR scale to bound raster allocation. The 512 KiB default output allowance leaves room for JSON overhead and other draft inputs under the API's default 2 MiB request body limit. The process deadline and available system resources still apply to long documents when the optional page ceiling is unset. A document that exceeds any configured limit returns an explicit error, as do partial conversions, unreadable PDFs, and locked PDFs. The route cancels extraction when the client disconnects. OCR may misread degraded scans and complex tables, so teachers still review extracted evidence when confirming rules.

### Compose

For the Docker Compose deployment, set `ADAPTIVE_CREATION_ENABLED=true` and `EDUCLAW_SERVER_IMAGE=educlaw-server:adaptive-pdf` in the deployment environment. Compose uses this image for both schema initialization and the API. Start the stack with `docker compose up -d --no-build` after building the API and Web images from the release source. The PDF image supplies the parser executable, script, and model directory.

## Local verification

Use any folder outside the repository for fixtures. With Pillow and ReportLab installed in a test environment, generate a native PDF with a table split across pages 9 and 10 and an image-only Chinese PDF. Supply a CJK TrueType font, such as `C:/Windows/Fonts/msyh.ttc` on Windows.

```sh
python python/adaptive_pdf/tests/make_fixtures.py /absolute/fixture/directory /absolute/path/to/cjk.ttf
```

Set `ADAPTIVE_PDF_TEST_FIXTURES` to the generated directory and use the configured interpreter and artifact paths above. `ADAPTIVE_PDF_TEST_FIXTURES` is a test input only.

```sh
pnpm --filter educlaw-server exec vitest run src/routes/adaptive-materials.test.ts
pnpm --filter educlaw-web exec vitest run src/components/skill-workspace/adaptive-materials.test.ts
cd python/adaptive_pdf
python -B -m unittest discover -v -s tests
```
