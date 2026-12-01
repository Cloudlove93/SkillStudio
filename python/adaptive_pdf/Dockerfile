# syntax=docker/dockerfile:1
ARG SERVER_IMAGE=educlaw-server:latest
FROM ${SERVER_IMAGE}

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates libgomp1 python3-venv \
    && rm -rf /var/lib/apt/lists/*

COPY python/adaptive_pdf/requirements.txt /opt/adaptive-pdf/requirements.txt
RUN python3 -m venv /opt/adaptive-pdf/venv \
    && /opt/adaptive-pdf/venv/bin/python -m pip install --no-cache-dir --upgrade pip \
    && /opt/adaptive-pdf/venv/bin/python -m pip install --no-cache-dir \
        --extra-index-url https://download.pytorch.org/whl/cpu torch==2.15.0+cpu torchvision==0.29.2+cpu \
    && /opt/adaptive-pdf/venv/bin/python -m pip install --no-cache-dir \
        -r /opt/adaptive-pdf/requirements.txt

RUN HF_HOME=/tmp/adaptive-pdf-prefetch /opt/adaptive-pdf/venv/bin/docling-tools models download \
        layout tableformer rapidocr --rapidocr-backend-lang onnxruntime:ch -o /opt/adaptive-pdf/models \
    && rm -rf /tmp/adaptive-pdf-prefetch

COPY python/adaptive_pdf/parse_pdf.py /opt/adaptive-pdf/parse_pdf.py

ENV ADAPTIVE_PDF_PYTHON=/opt/adaptive-pdf/venv/bin/python \
    ADAPTIVE_PDF_SCRIPT=/opt/adaptive-pdf/parse_pdf.py \
    ADAPTIVE_PDF_ARTIFACTS=/opt/adaptive-pdf/models
