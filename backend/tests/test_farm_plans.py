"""The farms of a project on its block of sea: north at the top, one scale for all of them."""

from pathlib import Path
from typing import Any

import pytest
from helpers import make_client

from owstudio.core.case.model import Farm, Turbine
from owstudio.core.windfarm.plan import farm_plans


def farm(name: str, *places: tuple[float, float], enabled: bool = True) -> Farm:
    turbines = [Turbine(lat=lat, lon=lon) for lat, lon in places]
    return Farm(id=name.lower(), name=name, enabled=enabled, turbines=turbines)


def test_farms_lie_as_on_the_map() -> None:
    # At 60 degrees north a degree of longitude is half as long as one of latitude
    north, south = farm_plans([farm("North", (60.5, 4), (60.5, 5)), farm("South", (59.5, 4.5))])
    assert (north.name, south.name) == ("North", "South")
    assert north.turbines == [(-0.5, -1), (0.5, -1)]
    assert south.turbines == [(0, 1)]


def test_farms_without_turbines_are_left_out_and_disabled_ones_kept() -> None:
    plans = farm_plans([farm("Empty"), farm("Off", (50, 0), (50, 0.1), enabled=False)])
    assert [plan.name for plan in plans] == ["Off"]
    assert plans[0].turbines == [(-1, 0), (1, 0)]
    assert farm_plans([farm("Empty")]) == [] == farm_plans([])


def test_one_place_is_in_the_middle() -> None:
    assert farm_plans([farm("Mast", (50, 1), (50, 1))])[0].turbines == [(0, 0), (0, 0)]


def test_a_farm_across_the_180th_meridian_stays_in_one_piece() -> None:
    turbines = farm_plans([farm("Far", (0, 179.9), (0, -179.9))])[0].turbines
    assert turbines == [(-1, 0), (1, 0)]


def test_the_plans_of_a_project(tmp_path: Path, reference: dict[str, Any]) -> None:
    client = make_client(tmp_path)
    case_id = client.post("/api/cases", json=reference).json()["id"]
    plans = client.get(f"/api/cases/{case_id}/farm-plans").json()
    assert [plan["name"] for plan in plans] == [reference["farms"][0]["name"]]
    points = plans[0]["turbines"]
    assert len(points) == 80
    assert max(abs(value) for point in points for value in point) == pytest.approx(1)
    assert client.get("/api/cases/nope/farm-plans").status_code == 404
