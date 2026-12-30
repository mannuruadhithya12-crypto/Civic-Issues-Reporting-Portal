# Reproducible ML Inference Service Container (M12.7 / M12.8)
# Measured RSS ~580-592 MB; allocate >= 1536 MB memory limit in deployment host.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    ML_INFERENCE_HOST=0.0.0.0 \
    ML_INFERENCE_PORT=5055 \
    ML_REGISTRY_PATH=/app/ml/registry/modelRegistry.json \
    ML_ARTIFACT_ROOT=/app/models/v2

WORKDIR /app

RUN groupadd --system mluser && useradd --system --gid mluser --create-home mluser

COPY server/ml/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r /app/requirements.txt

COPY server/ml/inference_service.py /app/ml/inference_service.py
COPY server/ml/registry/modelRegistry.json /app/ml/registry/modelRegistry.json

# Mount trusted v2 .joblib artifacts at /app/models/v2 (read-only volume in compose) or COPY via multi-repo build step
RUN mkdir -p /app/models/v2 && chown -R mluser:mluser /app

USER mluser
EXPOSE 5055

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5055/health', timeout=3)" || exit 1

CMD ["python", "-u", "/app/ml/inference_service.py"]
