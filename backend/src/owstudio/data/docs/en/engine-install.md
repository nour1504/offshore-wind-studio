---
title: Install the WRF/WPS engine
section: Compute
order: 40
summary: Install WRF/WPS on a Linux PC, or on Windows in a dedicated WSL.
related: compute, export, getting-started
---

**Compute > Install** installs and checks WRF/WPS. Nothing is installed at startup. The window says
where the engine goes, **Linux** or **WSL** depending on the computer, what will be installed and
its size.

## Where

- **Linux**: the computer that runs the software (a PC, or a server opened in a browser).
  **Change** chooses another folder: an absolute, dedicated Linux folder without spaces or `..`,
  with write access; it can be outside your home folder.
- **WSL**, on Windows: a dedicated Linux distribution, `OffshoreWindStudio-WRF` (Ubuntu 24.04, user
  `owstudio`), created the first time in the data folder of the software (`engine-wsl`) and used
  again afterwards. Enabling the WSL may require administrator approval and a restart; it is not
  always allowed on a work PC. Other distributions are not changed.

**Use an existing engine**: give the folder of an engine already installed by the software or by its
kit. It is kept as it is, nothing is compiled again.

The default is `~/OffshoreWindStudioEngine/wrf4.8.0-wps4.7.0-gnu13-v3`; an engine already
installed in the folder of an earlier recipe (`…-v1`, `…-v2`) is kept there and brought to this
one.
A nonempty folder unrelated to the installer is refused.

## Contents

| Component | Version |
|---|---|
| Official WRF, em_real, GNU, dmpar | 4.8.0, commit `06d4240ae9` |
| Official WPS, GNU, dmpar, GRIB1/GRIB2 | 4.7.0, commit `5feccecd63` |
| GNU C/C++/Fortran | 13.3.0 |
| OpenMPI | 4.1.6 |
| NetCDF C / Fortran | 4.9.2 / 4.6.1 |

Conda-forge libraries are installed with the engine. zlib, libpng and JasPer come from WPS
sources. The profile keeps the actual installed versions and their manifest.

## tslist outputs added to WRF

WRF is compiled with `wrf-tslist.patch`, applied to its official sources
(`share/wrf_timeseries.F` and `Registry/Registry.EM_COMMON`). Each `.TS` file gets five more
values per line: RMOL (1/L), BR, UST, PBLH and POWER of the grid cell in kW (0 without a
wind-farm parameterization). A `.TK` profile is written with the others: the TKE at each level,
QKE/2 with MYNN, TKE_PBL with MYJ, QNSE and BouLac, a missing value with the other schemes.
Nothing else changes in WRF. The application reads the power, the turbulence and the
stability at the tslist points there.

**Compute** reads in `wrf.exe` what the installed WRF writes: an older engine is reported, to be
reinstalled.

## Geography and space

| Choice | Space | To download |
|---|---|---|
| **High resolution**, the official NCAR package | 33 GB | 2.8 GB |
| **Low resolution**, for tests and teaching | 1 GB | 150 MB |
| **Already on this PC**, a WPS_GEOG folder | 0 GB | nothing |

WRF and WPS take 6 GB and the libraries 3 GB: 42 GB are needed in all with the high resolution,
10 GB with the low one, 9 GB with a geography already there. This includes what is used during the
installation. A geography found on the computer is chosen by itself (high resolution first):
nothing is downloaded.

A downloaded or sent geography goes next to the engine, into `geog/WPS_GEOG` or
`geog/WPS_GEOG_LOW_RES` (engine in `/app/ows/moteur`: `/app/ows/geog/...`). The input data go
into `donnees/`, at the same level.

Some special physics options need a geography complement. The window does not offer them: choose
**Already on this PC** with a WPS_GEOG folder that holds them, or install by hand with the kit and
its `--extra` option.

## During the installation

The software first checks the space, the network, the tools and the folder: a line shows only when
there is a problem. It then downloads and compiles: 20 minutes to 2 hours depending on the
connection and the processor. The **Compute** page shows the progress and its steps.

**Stop** interrupts the installation; **Resume** goes on from where it stopped, the completed steps
are kept. An error is said in a few words (disk full, network, NCAR blocked, compilation…); the
detail is in **Log**. A WRF without the tslist outputs is compiled again with them.

The final check covers sources, executables, libraries, MPI, NetCDF and geography indexes.
The profile is configured after success. Installation includes no weather download or
simulation. The recipe targets Linux x86_64 with glibc 2.17 or later.

## Reinstall or remove

In **Compute**:

- **Reinstall** compiles WRF and WPS again from their official sources, in the same folder,
  and keeps the libraries, the geography, the data and the calculations: 15 minutes to 1 hour
  depending on the processor, with no usable engine meanwhile. It is
  also what adds the tslist outputs to an engine installed before 0.7.4, and the `.TK`
  profile to an engine of 0.7.4.
- **Remove** removes WRF, WPS and the libraries. The geography, the input data and the
  calculations stay; Reinstall puts the engine back as it was, the libraries downloaded again
  (20 minutes to 2 hours).

Nothing is done while a calculation uses the engine. A reinstallation that stopped is resumed
with **Resume**.

To run a study on other infrastructure, use the [exported files and scripts](doc:export).
