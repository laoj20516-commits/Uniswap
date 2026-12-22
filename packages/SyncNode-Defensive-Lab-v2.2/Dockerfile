ARG PYTHON_IMAGE=python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7
FROM ${PYTHON_IMAGE}
WORKDIR /lab
COPY rbp.py isolation_probe.py isolated_teams.py team_workers.py runtime_store.py verify_evidence.py experiments.py monitors.py b01_monitors.py b01.py privacy.py integrity.py release-integrity.json app.js app.css dashboard.html detection.py mock_wallet.py mock_keystore.py workflow.py audit.py report.py scheduler.py replay.py lab.py acceptance.py run_docker_acceptance.py container_entry.py /lab/
COPY v21_dashboard.py release.py /lab/
COPY tests /lab/tests/
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
USER 65534:65534
CMD ["python", "container_entry.py"]
