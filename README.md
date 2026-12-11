# AIHydroHUB — simulation UI prototype

A static, dependency-free demonstration of the AIHydroHUB operations interface:

- operational overview for Gabčíkovo hydropower plant and the Devín profile;
- hourly Devín measurements with missing-hour estimates and 3-, 6-, and 24-hour reference horizons;
- rolling-origin backtesting of a persistence baseline at 3, 6 and 24 hours using original measurements only;
- monthly Devín historical context from 1950, with synthetic and archived data clearly separated;
- light theme by default and a dark-theme switch;
- asset inventory, static demo scenario comparison, example validation rules and simulation approval;
- visible source and data-quality indicators.

## Run

Start the local server:

```sh
cd /path/to/ai-hydro-hub/prototype
python3 serve.py
```

Open `http://localhost:8765`. The full application requires local
`data/devin_2025_wide.csv` and `data/devin_long_history.csv` files. These files
are intentionally excluded from Git and GitHub.

## Validation

Use Node.js 20 or newer with npm for the browser tests. CI uses Node.js 20
and Python 3.11. Node.js is not required to serve the application.

The automated checks start the local server, verify the HTML, JavaScript, CSS
and available CSV routes, and execute the browser behavior in a DOM harness:

```sh
npm ci
python3 -m unittest discover -s tests -v
npm test
```

Run `npm ci` after cloning or when `package-lock.json` changes. Browser tests
use synthetic in-memory CSV fixtures and do not require local source data.

When working in the complete project workspace, `serve.py` first uses
`../scrape/devin_2025_wide.csv` when available. The GitHub checkout does not
contain source data; place approved local CSV files in `data/` to run the full
prototype.

## Data source and quality

Hourly Q and h measurements for station `SK5127_HYDRO` come from DanubeHIS:
<https://www.danubehis.org/results/SK5127_HYDRO>. The archive was obtained on
28 October 2026. The 2025 file contains 8,660 of 8,760 expected hourly
measurements (98.9% Q coverage). Coverage is calculated only from original
measurements, never from filled values.

Missing hourly Q and h points are filled by linear interpolation between
neighbouring measurements. Missing edge points use the nearest available
measurement. Every filled point remains marked as an estimate and uses a
different line style from measured values. Estimates are not observations and
not official forecasts.

The metric cards and asset readings show the latest original measurement for
each variable independently, with its measurement time. Q and h can therefore
have different timestamps. Chart segments touching an estimated hourly value
use the estimate style; isolated monthly values remain visible as point markers.

The monthly chart has three clearly marked sections:

- **1950–2005:** synthetic seasonal illustration derived from the monthly
  climatology of measured daily averages for 2010–2019. These are not historical
  measurements or a validated reconstruction.
- **2006–2019:** monthly averages from original daily means in DanubeHIS.
- **2020–2026:** monthly averages from original hourly records in DanubeHIS.

Monthly summaries retain their original resolution and use the Bratislava local
calendar (CET/CEST), as do the daily files. Hours in the hourly source are
counted at most once; 23-hour and 25-hour days during clock changes are handled.
A month is displayed only when coverage is at least 80%. Months below 80%
remain blank. The monthly chart uses original observations only and does not
include filled hourly estimates.

## Prototype boundaries

The dashed blue line in the short-term chart is a naive persistence baseline
(the latest known value), not an AI model or official forecast. The displayed
MAE, RMSE and bias are retrospective persistence-baseline scores calculated
from measured pairs in the archive; estimated values are excluded. Example
forecast records distinguish `issue_time_utc`, `valid_time_utc`,
`lead_time_h`, source, unit and `quality_flag`. This prototype does not contain
an archive of historical VVB forecasts.

VDG, planning data, comparison scenarios and validation rules are synthetic.
The demo-plan time is separate from the application's current UTC time. Demo
validation checks only the example time window, duration and cycle count; it is
not production or safety validation. The production gate remains blocked.
The application does not connect to a live DanubeHIS feed, SHMÚ, VVB, SCADA or
PLC and does not send commands. Confirming a plan changes only local demo state
in the browser.
