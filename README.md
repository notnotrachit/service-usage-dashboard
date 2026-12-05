# Service usage dashboard

A morning view for an operations lead reviewing eight services across October 1–30, 2026. The default view flags **search** for investigation. Its weighted error rate rose from 0.84% in Oct 17–23 to 2.70% in Oct 24–30.

## Run

With Node.js 20 or newer, run `npm start` and open [localhost:4173](http://127.0.0.1:4173). The app has no dependencies to install. Set `PORT` to use a different local port.

Run `npm test` to check the cleanup rules, the regression signal, and the API filters.

## What the dashboard measures

- **Total requests** shows traffic volume across accepted records. Coverage is listed on the card.
- **Weighted error rate** divides total errors by total requests, so quiet days and services have proportionate influence.
- **Reported spend** adds known USD costs. The spend card and table indicate when costs are incomplete.

The signal compares the final seven calendar days in the selected range with the preceding seven days, separately for each service. It flags an increase of at least 0.25 percentage points and puts the largest increase at the top. Both weeks require complete service/region coverage and some traffic. The service and date filters apply to the entire dashboard. Search narrows the service table by name or region.

## Data handling

The original take-home JSON is included. At startup, the server prepares the data in memory.

| Issue | Treatment |
| --- | --- |
| Duplicate payments row, Oct 12 | Counted the identical row once. |
| `Payments-API` casing and conflicting payments rows, Oct 19 | Normalized service names. Both rows claimed the same service, region, and day with different values, so I excluded both. |
| Missing gateway row, Oct 19 | Marked the day as incomplete and used no imputed value. |
| Negative search cost, Oct 9 | Treated cost as unknown and kept the traffic and errors. |
| Two missing daily p95 latency values | Preserved nulls in the API. A fleet-wide p95 would require latency distributions or raw samples. |

Coverage assumes every observed service/region pair reports daily throughout the snapshot. Under that assumption, 238 of 240 records contribute traffic and 237 contribute spend. The partial daily rate for Oct 19 uses the available rows and is marked in the chart.

## API

`GET /api/usage` returns normalized rows, aggregates, service comparisons, and scoped data issues. Optional `service`, `from`, and `to` query parameters use the canonical service name and inclusive ISO dates within the source snapshot. Invalid filters return HTTP 400.

Example: `/api/usage?service=search&from=2026-10-24&to=2026-10-30`.

The data preparation and calculations live in `usage.js`, the HTTP layer in `server.js`, and the browser code in `public/`.

## What I would change next

I would add a reporting schedule per service and region. That would let coverage and alerts distinguish a missing record from a service that was intentionally offline or had yet to launch.
