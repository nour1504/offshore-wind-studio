"""The wind farms of a project seen from above, for the block of sea of the Projects page."""

import math
from collections.abc import Sequence
from dataclasses import dataclass

from owstudio.core.case.model import Farm


@dataclass(frozen=True)
class FarmPlan:
    name: str
    # Every turbine as (x, y): x towards the east, y towards the south
    turbines: list[tuple[float, float]]


def farm_plans(farms: Sequence[Farm]) -> list[FarmPlan]:
    """The farms that have turbines, disabled ones included, where they lie to each other.

    The farms share one scale: together they are centred, and the longer side of all of them goes
    from -1 to 1. Turbines at a single place are at (0, 0).
    """
    placed = [farm for farm in farms if farm.turbines]
    turbines = [turbine for farm in placed for turbine in farm.turbines]
    if not turbines:
        return []
    # Degrees of latitude around the first turbine, longitudes taken the short way round the Earth
    lon0 = turbines[0].lon
    lats = [turbine.lat for turbine in turbines]
    shrink = math.cos(math.radians((min(lats) + max(lats)) / 2))
    xs = [((turbine.lon - lon0 + 180) % 360 - 180) * shrink for turbine in turbines]
    middle_x, middle_lat = (min(xs) + max(xs)) / 2, (min(lats) + max(lats)) / 2
    half = max(max(xs) - min(xs), max(lats) - min(lats)) / 2
    scale = 1 / half if half > 1e-9 else 0.0
    points = iter(
        (round((x - middle_x) * scale, 4), round((middle_lat - lat) * scale, 4))
        for x, lat in zip(xs, lats, strict=True)
    )
    return [FarmPlan(farm.name, [next(points) for _ in farm.turbines]) for farm in placed]
