FROM node:22-bookworm-slim AS nodebits

FROM python:3.10-slim-bookworm
WORKDIR /lab

# Copy Node/npm from the official Node image (no nodesource installer at build time).
COPY --from=nodebits /usr/local /usr/local

COPY . /lab
ENV PYTHONDONTWRITEBYTECODE=1
RUN python -m compileall -q src tests tools \
 && cd web && npm install --ignore-scripts --omit=dev

ENV BYPASS_LAB_EVIDENCE_DIR=/tmp/bypass-lab-evidence
CMD ["python", "-B", "tools/run_acceptance.py"]
