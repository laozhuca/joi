FROM python:3.12-slim
WORKDIR /app
COPY joi.py .
ENV PYTHONUNBUFFERED=1
USER nobody
CMD ["python", "joi.py"]
