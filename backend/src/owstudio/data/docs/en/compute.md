---
title: Local compute profiles
section: Compute
order: 50
summary: Use WRF/WPS on Windows with dedicated WSL or directly on Linux.
related: engine-install, export, storage
---

The software targets Linux: a Linux PC, a cluster, or a Linux server opened in a browser. On Windows, the engine runs in a WSL, kept for now. **Compute** shows the WRF/WPS engine of the computer that runs the software:

- **Linux**: in a folder of this computer;
- **WSL**: in the `OffshoreWindStudio-WRF` distribution, user `owstudio`.

**Install** installs the engine and sets it up once checked. **Use an existing engine** asks for the
folder of an engine already installed. The 3D view reads the geography there (WPS_GEOG).

## Folders

Profile paths are Linux paths. WRF, WPS and WPS_GEOG point to the executables and the
geography. A parent folder is accepted: **Verify** and the scripts use the right subfolder and
report it. The input data folder (GFS, ERA5) is shared by all calculations. The scripts
download the data there and ungrib reads it there. It must be writable.

A path changed here also reaches **WRF files** and the cleanup in **Storage**. Not the reverse:
a path changed by hand in WRF files only holds for those files.

An engine installed before version 0.6.2 keeps its data inside the engine (`<engine>/input`).
**Compute** shows it ("Inside the engine (before 0.6.2)"): **Move to …** puts them into the
shared folder next to the engine, without downloading anything again.
The application's local folders are set separately in **Settings**.

## Engine

**Reinstall** compiles WRF and WPS again in their folder; **Remove** removes the engine and keeps the
geography, the input data and the calculations. See [Install the engine](doc:engine-install).

**Verify installation** checks executables and paths without simulating.

To prepare files and scripts to run elsewhere, see [Export a run](doc:export).
