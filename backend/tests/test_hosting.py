"""The app has to keep working inside a host that sets up its own telemetry.

Vercel's Python runtime installs a global OpenTelemetry logger provider whose
``get_logger`` takes only a name. FastAPI's built-in telemetry switches itself
on when it finds a configured provider, and calls ``get_logger`` the standard
way, with a version, schema URL and attributes - so every request failed with
a 500 before reaching a route. Tally doesn't use OpenTelemetry, so the app
turns FastAPI's off; this test runs the app under a provider like Vercel's.

It runs in a fresh interpreter because a global provider can only be set once
per process.
"""

from __future__ import annotations

import os
import subprocess
import sys
import textwrap
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent

SCRIPT = textwrap.dedent(
    """
    from opentelemetry import _logs

    class OnlyANameProvider(_logs.LoggerProvider):
        def get_logger(self, name):  # the shape of Vercel's
            return _logs.NoOpLogger(name)

    _logs.set_logger_provider(OnlyANameProvider())

    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as client:
        response = client.get("/api/health")
    print(response.status_code)
    """
)


def test_requests_still_work_when_the_host_has_its_own_logger_provider(tmp_path):
    env = {
        **os.environ,
        "PYTHONPATH": str(BACKEND),
        "TALLY_DATABASE_URL": f"sqlite+pysqlite:///{(tmp_path / 'hosted.db').as_posix()}",
    }
    run = subprocess.run([sys.executable, "-c", SCRIPT], cwd=tmp_path, env=env,
                         capture_output=True, text=True, timeout=120)
    assert run.returncode == 0, run.stderr[-2000:]
    assert run.stdout.strip().splitlines()[-1] == "200"
