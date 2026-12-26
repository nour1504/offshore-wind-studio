---
title: Importing coordinates
section: Wind farms
order: 50
summary: Paste or import turbine positions (degrees, UTM or EPSG) and check the preview before adding them.
related: getting-started, namelists, results
---

**Wind farms > Add turbines > Coordinates**: paste the rows of a spreadsheet, type them, or open a file. The **system** says what the two numbers are:

- **Detect**: latitude and longitude, in the order read in the column titles or, without titles, the one that places the points closest to the domain;
- **Latitude, longitude** or **Longitude, latitude**: the order is imposed;
- **UTM**: easting and northing in meters, with the zone;
- **Other (code)**: any other projected system, by its EPSG code.

A shapefile without its `.prj` file asks for the system. Check the preview before adding or replacing: number of turbines, positions and type. A row that is not a position is marked in red and is not added.

Official reference: [WRF User Guide](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/) · [WPS](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/wps.html) · [WRF Physics](https://www2.mmm.ucar.edu/wrf/site/documentation/users_guide/physics.html).

