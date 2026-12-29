"""Read WRF time series outputs (prefix.dNN.TS and the vertical profile files).

Each file starts with a line describing the location; then the TS file has one line per time step, a
profile file the model time in hours and one value per model level. Profile heights (PH) are above
sea level at the mass levels; minus the header's ground elevation, above ground. A WRF built with
data/engine-kit/wrf-tslist.patch writes five more values per TS line (TS_PATCHED) and a TK profile
file (the TKE: QKE / 2 with MYNN, TKE_PBL with MYJ, QNSE and BouLac; QK, the QKE of MYNN, with the
patch of 0.7.4); the layout is told by the number of values in a line.
"""

import math
import re
import threading
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

from owstudio.core.i18n import tr
from owstudio.core.method.averaging import weighted_means
from owstudio.core.times import WRF_DATE

# Columns of the TS file without the solar diagnostics, after README.tslist
TS_COLUMNS = [
    "id", "ts_hour", "id_tsloc", "ix", "iy", "t", "q", "u", "v", "psfc",
    "glw", "gsw", "hfx", "lh", "tsk", "tslb1", "rainc", "rainnc", "clw",
]  # fmt: skip
# The values the installer's patch adds after them: 1/L of the surface layer scheme (m-1), bulk
# Richardson number, friction velocity (m/s), boundary layer height (m), and the power of the
# wind farm parameterization in the grid cell (kW; 0 where no parameterization runs)
TS_PATCHED = ["rmol", "br", "ust", "pblh", "power"]
MISSING = 1e29
# Values too wide for their Fortran field are printed as asterisks
STARS = re.compile(r"\*+")
# Files read kept in memory, the most recently used first, up to this size
CACHE_BYTES = 512 * 1024 * 1024
HEADER = re.compile(
    r"^(?P<name>.{25}) ?(?P<domain>[ \d]{2})(?P<id>[ \d]{3}) (?P<prefix>\S+)\s+"
    r"\(\s*(?P<lat>-?[\d.]+),\s*(?P<lon>-?[\d.]+)\)\s+"
    r"\(\s*(?P<i>\d+),\s*(?P<j>\d+)\)\s+"
    r"\(\s*(?P<glat>-?[\d.]+),\s*(?P<glon>-?[\d.]+)\)\s+"
    r"(?P<elevation>-?[\d.]+) meters,?\s*(?P<start>\d{4}-\d{2}-\d{2}_\d{2}:\d{2}:\d{2})?"
)


@dataclass(frozen=True)
class Location:
    name: str
    prefix: str
    domain: int
    lat: float
    lon: float
    i: int
    j: int
    grid_lat: float
    grid_lon: float
    elevation: float
    start: datetime | None


def read_header(line: str) -> Location:
    match = HEADER.match(line.rstrip("\n"))
    if not match:
        raise ValueError(
            tr(
                f"Unrecognised time series header: {line!r}",
                f"En-tête de série temporelle non reconnu : {line!r}",
            )
        )
    g = match.groupdict()
    start = datetime.strptime(g["start"], WRF_DATE) if g["start"] else None
    return Location(
        name=g["name"].strip(),
        prefix=g["prefix"],
        domain=int(g["domain"]),
        lat=float(g["lat"]),
        lon=float(g["lon"]),
        i=int(g["i"]),
        j=int(g["j"]),
        grid_lat=float(g["glat"]),
        grid_lon=float(g["glon"]),
        elevation=float(g["elevation"]),
        start=start,
    )


# (path, modification time, size, kind) -> location, frame and its size in bytes
_frames: OrderedDict[tuple[str, int, int, str], tuple[Location, pd.DataFrame, int]] = OrderedDict()
_frames_lock = threading.Lock()


def _cached(
    path: Path, kind: str, build: Callable[[str, np.ndarray], tuple[Location, pd.DataFrame]]
) -> tuple[Location, pd.DataFrame]:
    """What ``build`` makes of a time series file's header and table, made once while the file is
    unchanged (same size and modification time). Each caller gets its own shallow copy: with pandas'
    copy-on-write, its changes never reach the kept frame."""
    stat = path.stat()
    key = (str(path), stat.st_mtime_ns, stat.st_size, kind)
    with _frames_lock:
        found = _frames.get(key)
        if found is not None:
            _frames.move_to_end(key)
            return found[0], found[1].copy(deep=False)
    header, values = _parse(path)
    location, frame = build(header, values)
    # The frame holds the numbers of the table read: its size, without pandas' slow count
    size = int(values.nbytes)
    with _frames_lock:
        _frames[key] = (location, frame, size)
        while sum(entry[2] for entry in _frames.values()) > CACHE_BYTES and len(_frames) > 1:
            _frames.popitem(last=False)
    return location, frame.copy(deep=False)


def _parse(path: Path) -> tuple[str, np.ndarray]:
    with path.open(encoding="ascii", errors="replace") as f:
        header = f.readline()
        text = f.read()
    if "*" in text:
        text = STARS.sub(" nan ", text)
    lines = [line for line in text.splitlines() if line.strip()]
    width = len(lines[0].split()) if lines else 0
    tokens = text.split()
    if width and len(tokens) == len(lines) * width:
        values = np.array(tokens, dtype=float).reshape(len(lines), width)
    else:
        # Lines of different lengths (a file cut while being written): the lines that read as
        # numbers with the usual number of columns
        rows = []
        for line in lines:
            try:
                rows.append([_number(token) for token in line.split()])
            except ValueError:
                continue
        lengths = [len(r) for r in rows]
        width = max(set(lengths), key=lengths.count) if rows else 0
        kept = [r[:width] for r in rows if len(r) >= width]
        values = np.array(kept, dtype=float).reshape(len(kept), width)
    values[values > MISSING] = np.nan
    return header, values


def _number(token: str) -> float:
    """Fortran prints values too wide for their field, such as the 1.E30 marking missing
    data, as asterisks."""
    return math.nan if token.startswith("*") or token == "nan" else float(token)


def _times(location: Location, hours: np.ndarray) -> pd.DatetimeIndex:
    start = pd.Timestamp(location.start) if location.start else pd.Timestamp(0)
    # Hours are written with six decimals (3.6 ms): round to the tenth of a second
    return start + pd.to_timedelta(np.round(hours * 36000) / 10, unit="s")


def read_surface(path: Path) -> tuple[Location, pd.DataFrame]:
    return _cached(path, "surface", _surface)


def _surface(header: str, values: np.ndarray) -> tuple[Location, pd.DataFrame]:
    location = read_header(header)
    if values.shape[1] == len(TS_COLUMNS) + len(TS_PATCHED):
        columns = TS_COLUMNS + TS_PATCHED
    else:
        # Other layouts (the solar diagnostics): the usual values first, the rest unnamed
        columns = TS_COLUMNS[: values.shape[1]] + [
            f"extra{k}" for k in range(max(0, values.shape[1] - len(TS_COLUMNS)))
        ]
    frame = pd.DataFrame(values, columns=columns)
    frame.index = _times(location, frame["ts_hour"].to_numpy())
    return location, frame.drop(columns=["id", "ts_hour", "id_tsloc", "ix", "iy"])


def read_profile(path: Path) -> pd.DataFrame:
    return _cached(path, "profile", _profile)[1]


def _profile(header: str, values: np.ndarray) -> tuple[Location, pd.DataFrame]:
    location = read_header(header)
    frame = pd.DataFrame(values[:, 1:], columns=range(1, values.shape[1]))
    frame.index = _times(location, values[:, 0])
    return location, frame


def interpolate_rows(heights: np.ndarray, values: np.ndarray, target: float) -> np.ndarray:
    """Each row's value at the height ``target``, linear between the levels around it (heights
    increasing with the level); NaN outside the levels. Rows with a missing level use the
    others."""
    z, v = np.asarray(heights, dtype=float), np.asarray(values, dtype=float)
    out = np.full(len(z), np.nan)
    if z.ndim != 2 or z.shape[1] < 2:
        return out
    complete = np.isfinite(z).all(axis=1) & np.isfinite(v).all(axis=1)
    rows = np.flatnonzero(complete)
    if rows.size:
        zz, vv = z[rows], v[rows]
        k = np.clip((zz <= target).sum(axis=1) - 1, 0, zz.shape[1] - 2)[:, None]
        z1, z2 = np.take_along_axis(zz, k, 1)[:, 0], np.take_along_axis(zz, k + 1, 1)[:, 0]
        v1, v2 = np.take_along_axis(vv, k, 1)[:, 0], np.take_along_axis(vv, k + 1, 1)[:, 0]
        with np.errstate(divide="ignore", invalid="ignore"):
            value = v1 + (target - z1) / (z2 - z1) * (v2 - v1)
        inside = (zz[:, 0] <= target) & (target <= zz[:, -1])
        out[rows] = np.where(inside, value, np.nan)
    for row in np.flatnonzero(~complete):
        ok = np.isfinite(z[row]) & np.isfinite(v[row])
        if ok.sum() >= 2:
            out[row] = np.interp(target, z[row][ok], v[row][ok], left=np.nan, right=np.nan)
    return out


def average(frame: pd.DataFrame, seconds: int, start: pd.Timestamp | None = None) -> pd.DataFrame:
    """Time-weighted means over ]t - seconds, t], stamped at t (core/method/averaging.py):
    each value counts for the model step ending at it; directions from the mean components.
    Incomplete intervals are left out; frame.attrs["averaging"] says what was done."""
    if seconds <= 0 or frame.empty:
        return frame
    vectors = {
        direction: components
        for direction, components in (
            ("wind_direction_hub", ("u_hub", "v_hub")),
            ("wind_direction_10m", ("u_10m", "v_10m")),
        )
        if set(components) <= set(frame.columns)
    }
    means = weighted_means(frame, seconds, start, vectors)
    result = means.frame
    result.attrs["averaging"] = means.note
    result.attrs["excluded_intervals"] = means.excluded
    return result
