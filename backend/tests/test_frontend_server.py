"""What the interface expects from the server, checked against the server's own values.

Reads the interface's sources (frontend/src)."""

import re
from pathlib import Path
from typing import get_args

import pytest

from owstudio.core.extract.catalogue import Status

SRC = Path(__file__).resolve().parents[2] / "frontend" / "src"
pytestmark = pytest.mark.skipif(not SRC.is_dir(), reason="interface sources not present")


def test_the_interface_sorts_the_diagnostics_by_a_status_the_server_gives() -> None:
    """Regression: the variable lists left out the status "unavailable", which the server never
    gives ("impossible"): a quantity the files cannot give was offered, then refused."""
    compared = {
        status
        for path in (SRC / "pages").rglob("*.ts*")
        for status in re.findall(r'\bd\.status [!=]== "([a-z]+)"', path.read_text(encoding="utf-8"))
    }
    assert "impossible" in compared and compared <= set(get_args(Status)), compared
