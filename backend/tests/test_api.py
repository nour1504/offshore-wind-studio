import mimetypes
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest
from helpers import make_client, wsl_profile


def test_create_list_get_save_and_delete(tmp_path: Path, reference: dict[str, Any]) -> None:
    client = make_client(tmp_path)
    created = client.post("/api/cases", json=reference)
    assert created.status_code == 201
    case_id = created.json()["id"]

    listed = client.get("/api/cases").json()
    assert [c["id"] for c in listed] == [case_id] and listed[0]["last_run_state"] == "idle"
    case = client.get(f"/api/cases/{case_id}").json()
    assert case["name"] == "Horns Rev reference"
    assert case["farms"][0]["id"] == "main" and len(case["farms"][0]["turbines"]) == 80

    case["description"] = "edited from the interface"
    assert client.put(f"/api/cases/{case_id}", json=case).status_code == 200
    assert client.get(f"/api/cases/{case_id}").json()["description"] == "edited from the interface"
    assert client.delete(f"/api/cases/{case_id}").status_code == 204
    assert client.get("/api/cases").json() == []


def test_invalid_case_is_rejected_with_reason(tmp_path: Path, reference: dict[str, Any]) -> None:
    client = make_client(tmp_path)
    reference["grid"]["domains"][1]["i_parent_start"] = 90
    response = client.post("/api/cases", json=reference)
    assert response.status_code == 422
    assert "extends beyond its parent" in response.text


def test_unknown_case_is_404(tmp_path: Path) -> None:
    assert make_client(tmp_path).get("/api/cases/nope").status_code == 404


def test_geometry_has_domains_and_turbines(tmp_path: Path, reference: dict[str, Any]) -> None:
    features = make_client(tmp_path).post("/api/geometry", json=reference).json()["features"]
    kinds = [f["properties"]["kind"] for f in features]
    assert kinds.count("domain") == 2 and kinds.count("turbine") == 80
    assert features[1]["properties"]["dx"] == 3000


def test_geometry_knows_wrf_built_in_turbine(tmp_path: Path, reference: dict[str, Any]) -> None:
    # Turbines of type 1 without a table of the project: WRF's own table, so a height on the map
    reference["turbine_types"] = {}
    features = make_client(tmp_path).post("/api/geometry", json=reference).json()["features"]
    turbine = next(f["properties"] for f in features if f["properties"]["kind"] == "turbine")
    assert turbine["model"] == "WRF generic 2 MW"
    assert turbine["hub_m"] > 0 and turbine["rotor_m"] > 0


def test_checks_and_namelists_for_unsaved_case(tmp_path: Path, reference: dict[str, Any]) -> None:
    client = make_client(tmp_path)
    reference["physics"]["bl_pbl_physics"] = [1, 1]
    issues = client.post("/api/checks", json=reference).json()
    assert issues[0]["severity"] == "error"
    texts = client.post("/api/namelists", json=reference).json()
    assert texts["namelist.wps"].startswith("&share")
    assert "windfarm_opt = 0, 1" in texts["namelist.input"]


def test_profiles_can_be_saved_without_any_connection(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    profile = wsl_profile().model_dump()
    saved = client.put("/api/profiles/wsl-test", json=profile).json()
    assert [p["id"] for p in saved["profiles"]] == ["wsl-test"] and saved["profiles"][0][
        "missing"
    ] == []
    assert client.get("/api/settings").json()["default_profile"] == "wsl-test"
    assert client.delete("/api/profiles/wsl-test").json()["profiles"] == []


def test_settings_changed_at_the_same_moment_are_all_saved(tmp_path: Path) -> None:
    client = make_client(tmp_path)

    def change(language: str) -> int:
        return client.patch("/api/settings", json={"language": language}).status_code

    with ThreadPoolExecutor(8) as windows:
        assert set(windows.map(change, ["en", "fr"] * 40)) == {200}


def test_storage_lists_every_location(tmp_path: Path) -> None:
    usage = make_client(tmp_path).get("/api/storage").json()
    keys = [loc["key"] for loc in usage["locations"]]
    assert keys == ["cases", "input", "observations", "exports", "videos", "reports", "jobs"]
    assert usage["data_root"] == str(tmp_path / "data")


def test_folder_sizes_count_what_rglob_counts(tmp_path: Path) -> None:
    """One walk gives the size of a location and of every folder below it (the Storage page):
    what summing the files of rglob gives for each, links to folders not followed, a link to a
    file counted at its target's size, a broken link left out."""
    from owstudio.core.storage import folder_size, folder_sizes

    top = tmp_path / "cases"
    (top / "a" / "runs" / "r1" / "outputs").mkdir(parents=True)
    (top / "b").mkdir()
    (top / "case.yaml").write_bytes(b"x" * 10)
    (top / "a" / "runs" / "r1" / "outputs" / "wrfout").write_bytes(b"x" * 1000)
    (top / "a" / "runs" / "r1" / "run.json").write_bytes(b"x" * 7)
    (top / "b" / "data.csv").write_bytes(b"x" * 33)
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "big").write_bytes(b"x" * 5000)
    try:
        (top / "b" / "to-file").symlink_to(outside / "big")
        (top / "b" / "to-folder").symlink_to(outside, target_is_directory=True)
        (top / "b" / "broken").symlink_to(tmp_path / "nowhere")
    except OSError:
        pass  # no right to make links here: the walk is checked without them
    sizes = folder_sizes(top)
    folders = [top, *(p for p in top.rglob("*") if p.is_dir() and not p.is_symlink())]
    assert set(sizes) == set(folders)
    for folder in folders:
        assert sizes[folder] == sum(p.stat().st_size for p in folder.rglob("*") if p.is_file())
        assert folder_size(folder) == sizes[folder]
    assert sizes[top / "a" / "runs" / "r1"] == 1007 and sizes[top] >= 1050
    assert folder_size(tmp_path / "missing") == 0 and folder_size(top / "case.yaml") == 10


def test_the_old_input_folder_becomes_the_map_cache(tmp_path: Path) -> None:
    from owstudio.core.storage import Storage

    (tmp_path / "input" / "basemap").mkdir(parents=True)
    storage = Storage(tmp_path)
    storage.ensure()
    assert storage.input_root == tmp_path / "cache"
    assert (tmp_path / "cache" / "basemap").is_dir() and not (tmp_path / "input").exists()


def test_turbine_catalogue_has_curves_and_metrics(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    catalog = client.get("/api/turbines/catalog").json()
    names = [entry["name"] for entry in catalog]
    assert "IEA Reference 15MW 240" in names and "WRF generic 2 MW" in names
    iea = next(e for e in catalog if e["id"] == "iea-reference-15mw-240")
    assert iea["turbine"]["hub_height_m"] == 150
    assert 0.4 < iea["max_cp"] < 16 / 27
    assert iea["specific_power"] == pytest.approx(15e6 / (3.14159265 * 120**2), rel=1e-6)
    table = client.post("/api/turbines/wrf-table", json=iea["turbine"]).text
    assert table.splitlines()[1] == "150 240 0.1 15"


def test_coordinates_endpoint_reads_pasted_text(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    response = client.post(
        "/api/coordinates/parse", json={"text": "Easting;Northing\n423000;6150000", "utm_zone": 32}
    ).json()
    assert response["points"][0]["lat"] == pytest.approx(55.49, abs=1e-2)
    bad = client.post("/api/coordinates/parse", json={"text": "423000;6150000"})
    assert bad.status_code == 422 and "UTM" in bad.text


def test_structured_namelists_separate_generated_and_overridden(
    tmp_path: Path, reference: dict[str, Any]
) -> None:
    client = make_client(tmp_path)
    reference["namelist_input"] = {"dynamics": {"epssm": 0.2}, "diags": {"p_lev_diags": 1}}
    files = client.post("/api/namelists/structured", json=reference).json()
    namelist = files["namelist.input"]
    assert "epssm" not in namelist["generated"]["dynamics"]
    assert namelist["final"]["dynamics"]["epssm"] == 0.2
    assert list(namelist["final"])[-1] == "diags"
    schema = client.get("/api/namelist/schema").json()
    assert schema["groups"]["dynamics"]["epssm"]["type"] == "real"


def test_a_blank_project_starts_empty_with_the_standard_windows(tmp_path: Path) -> None:
    client = make_client(tmp_path)
    blank = client.get("/api/blank-case").json()
    assert blank["farms"] == [] and blank["turbine_types"] == {}
    assert blank["windows"] == {"useful_hours": 72, "grouping": "month", "restart": False}
    assert blank["spin_up_hours"] == 12 and blank["format_version"] == 2
    assert blank["namelist_input"] == {} and blank["time_series"]["points"] == []
    # Nothing placed yet: no domain, no scheme; what is missing is something to do, not an error
    assert blank["grid"]["domains"] == [] and blank["farm_scheme"] is None
    # The offshore preset is what it starts with: the values of a domain and its nest
    preset = client.post("/api/presets/offshore-wind", json=blank).json()
    assert preset == {"physics": blank["physics"], "dynamics": blank["dynamics"]}
    blank["farms"] = [
        {"id": "f1", "name": "Farm 1", "enabled": True, "properties": {}, "turbines": []}
    ]
    issues = client.post("/api/checks", json=blank).json()
    assert issues and all(i["severity"] == "info" for i in issues)
    assert client.post("/api/geometry", json=blank).status_code == 200


def test_farms_can_be_placed_before_the_first_domain(
    tmp_path: Path, reference: dict[str, Any]
) -> None:
    client = make_client(tmp_path)
    blank = client.get("/api/blank-case").json()
    blank["farms"], blank["turbine_types"] = reference["farms"], reference["turbine_types"]
    # No scheme to run in yet does not set them aside: the map shows them like any simulated farm
    turbines = client.post("/api/geometry", json=blank).json()["features"]
    assert len(turbines) == 80 and all(t["properties"]["enabled"] for t in turbines)
    issues = client.post("/api/checks", json=blank).json()
    assert [(i["severity"], i["page"]) for i in issues] == [("info", "domains")]
    assert client.post("/api/cases", json=blank).status_code == 201


def test_the_interface_keeps_its_types_whatever_the_registry_says(tmp_path: Path) -> None:
    web = tmp_path / "web"
    web.mkdir()
    expected = {"app.js": "text/javascript", "worker.mjs": "text/javascript", "app.css": "text/css"}
    for name in expected:
        (web / name).write_text("")
        mimetypes.add_type("text/plain", Path(name).suffix)
    client = make_client(tmp_path, static_dir=web)
    for name, kind in expected.items():
        assert client.get(f"/{name}").headers["content-type"].startswith(kind)
