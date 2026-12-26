FROM python:3.11-slim AS builder
WORKDIR /app

COPY apps/ai-engine/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --prefix=/install -r requirements.txt

FROM python:3.11-slim AS runner
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

RUN addgroup --system agentsphere && adduser --system --ingroup agentsphere aiuser

COPY --from=builder /install /usr/local
COPY apps/ai-engine/app ./app

USER aiuser
EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
