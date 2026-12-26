---
title: Farms
section: Wind farms
order: 50
summary: Create farms, place turbines in them and switch each one on or off for the run.
related: turbines, coordinates, fitch, mav, results
---

Each farm has a stable identifier, a name and turbines. Disabling a farm retains its layout but removes its turbines from the run. Without a wind-farm parameterization, turbines have no effect on WRF.

Under **Map**, the list of the panel chooses the farm; three tabs below:

- **Turbines**: their number, their power, **Simulated**, and the two ways to add some:
  **Add turbines** (coordinates, file or grid) and **Place by click** (one click on the map, one
  turbine).
- **Farm**: the name, the identifier, the symbol and its color. No effect on the positions or on
  the run.
- **Notes**: free lines (operator, year…).

On every map, each turbine has the symbol and the color of its farm; the legend names them. The
name of the farm shows above it when the map is close enough. Closer still, the turbines stand up
in 3D, at the size of their type (a type without a table takes the size of WRF's turbine).
Dragging with the right button turns and tilts the map.

## Add turbines

**Coordinates**: paste the rows of a spreadsheet (name, latitude, longitude, type), type them, or
open a file (CSV, text, KML, GeoJSON, Shapefile). See [Import coordinates](doc:coordinates).

**Grid**, in two ways:

- **Around a center**: rows around a point typed or clicked on the map.
- **Inside an outline**: an outline read in a file (KML, GeoJSON, Shapefile), filled with
  turbines, with an **edge setback**.

Settings of the grid: the spacing **in the row** and **between rows**, the **orientation**
(clockwise from east), **aligned** or **staggered** rows. The preview shows the turbines already
there in gray and the new ones with the symbol of the farm. **Add** keeps those of the farm;
**Replace** replaces them. Coordinates stay editable in the table.

Wake losses require comparable runs with identical inputs, dates and domains. A multi-farm study plans subsets: three farms give eight combinations, including no turbines. Farm-alone, one-neighbor and all-neighbor energy are distinct comparisons; their effects need not add linearly.

Official reference: [WRF User Guide](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/) · [WPS](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/wps.html) · [WRF Physics](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/physics.html).

