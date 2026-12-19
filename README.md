# CivicaX

Street-level flood warnings and civic help for the Kedarnath–Mandakini valley in Uttarakhand.

**Live app:** https://akshayjadhav237237-cmd.github.io/CivicaX/
**How the forecast works:** https://akshayjadhav237237-cmd.github.io/CivicaX/how-it-works/

In June 2013 the Mandakini rose faster than any warning could travel. CivicaX tries to give the
next storm a head start. Every ten minutes it reads satellite rainfall and soil moisture,
estimates how much water will reach the river and whether the channel can carry it, and gives
each of five stretches of the valley, from Kedarnath down to Sonprayag, a flood score. When a
score crosses a threshold, everyone in that stretch gets an alert with the nearest open shelter
and a route uphill.

The same app handles everyday civic problems (potholes, blocked drains, broken street lights), so
people already know how to use it before a flood.

> **CivicaX is an independent project, not an official warning service.** Its forecasts can be
> wrong. Always follow orders from the district administration, SDRF and police. In an
> emergency call 112, or the Uttarakhand disaster control room on 1070.

The app works in English and Hindi. The language switch changes the whole screen.

## Who uses it

| Role | What they get |
| --- | --- |
| Residents and pilgrims | Flood risk for their stretch of valley, nearest shelter, a route uphill, SOS with location, civic and safety reports, missing-person reports |
| Rescue teams | SOS calls sorted by urgency, road closures, volunteers who are free, safe routes |
| Civic departments | Complaint queue for their department, from submitted to resolved |
| District officials | Situation briefing, relief camps, missing persons, dam storage, resource estimates, audit log |
| Administrators | Users and roles, official ID whitelist, health of every data source |

## How the forecast works

1. **Readings.** NASA GPM IMERG (satellite rainfall), NASA SMAP (soil moisture), Open-Meteo
   (rain forecast), SRTM 30 m elevation and OpenStreetMap waterways. Each reading is tagged as
   measured, modelled, fallback or missing.
2. **Run-off.** The SCS curve-number method, adjusted for steep slopes and for the last three
   days of rain, gives how much of the storm runs straight into the river.
3. **River flow.** Run-off from each zone's catchment becomes a peak flow.
4. **Channel capacity.** Manning's equation, with each zone's channel width, depth and slope,
   gives how much the river can carry before it spills, and how deep the water would be.
5. **Travel time.** The flood wave is routed downstream zone by zone, to estimate when it
   reaches each one.
6. **Score.** Each zone gets 0–100: the higher of a rain-and-soil score and a river-loading
   score. 40 = Watch, 60 = High, 80 = Critical (river expected to reach the top of its banks).
   Alerts go out only when a level changes.

What it cannot do: it is a model and has not yet been checked against official river gauge
records. Satellite rainfall arrives a few hours late and covers about 10 km cells, so a
cloudburst over one slope can be missed. It does not forecast glacial lake bursts, landslide
dams or debris flows on their own. The full list is on the
[method page](https://akshayjadhav237237-cmd.github.io/CivicaX/how-it-works/).

The engine lives in `server/modules/hydrology/` and is tested in
`server/test/hydrology-validation.test.js`. The same engine runs in the browser on the home
page, so you can add rain and watch each step change.

### Zones

| Zone | Name |
| --- | --- |
| A | Mandakini North Bank, Kedarnath |
| B | Temple Complex Plaza, Kedarnath |
| C | Rambara Bridge Approach |
| D | Gaurikund |
| E | Sonprayag Confluence |

## What is live and what is sample data

- **Live:** weather and satellite readings, flood scores, and everything people enter in the app.
- **Sample:** the two incidents on the situation-report page and the 2013 flood drill. They are
  labelled as samples in the app.
- **Demo accounts:** shared by everyone, so do not enter real information in them.

| Role | Email | Password |
| --- | --- | --- |
| Citizen | `citizen@civicax.demo` | `demo1234` |
| Responder | `responder@civicax.demo` | `demo1234` |
| Department | `dept@civicax.demo` | `demo1234` |
| Government | `gov@civicax.demo` | `demo1234` |
| Admin | `admin@civicax.demo` | `demo1234` |

## Built with

- **Client:** React 19, Vite, Tailwind CSS 4, Leaflet, Zustand, Socket.io client. Installable
  as an app and keeps working offline with the last data it saw.
- **Server:** Node.js 20, Express 5, Socket.io, Prisma with PostgreSQL.
- **Written briefings:** Gemini or OpenAI if a key is set; otherwise a rule-based briefing. The
  AI receives only flood figures, never personal data.
- **Hosting:** GitHub Pages (client), Render (server), Supabase (database and photo storage).
  All on free plans; see [DEPLOYMENT.md](./DEPLOYMENT.md).

## Run it locally

You need Node.js 20 and PostgreSQL 14 or later (local, or a free Supabase project).

```bash
git clone https://github.com/akshayjadhav237237-cmd/CivicaX.git
```

```bash
cd CivicaX/server
```

Create `server/.env`:

```env
PORT=3001
NODE_ENV=development
DATABASE_URL="postgresql://postgres:password@localhost:5432/civicax"
JWT_SECRET="change-me-to-a-long-random-string"
JWT_REFRESH_SECRET="change-me-to-another-long-random-string"
# Optional: GEMINI_API_KEY or OPENAI_API_KEY for written briefings
# Optional: SEED_DEMO_DATA=false to skip demo accounts on boot
```

Set up the database and start the server:

```bash
npm install
```

```bash
npx prisma db push
```

```bash
npm run dev
```

In a second terminal, start the client:

```bash
cd CivicaX/client
```

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:5173. In development the client reaches the server at `http://localhost:3001` through the Vite proxy; set
`VITE_API_BASE_URL` and `VITE_WS_URL` in `client/.env` to point it elsewhere.

### Checks

```bash
cd server && npm test
```

```bash
cd client && npm run lint && npm run i18n:verify && npm run build
```

`i18n:verify` fails if any English phrase in the client has no Hindi translation. To add new
phrases to `client/src/i18n/hi-phrases.json`, run `npm run i18n:update` and fill in the empty
values.

## API

All routes are under `/api/v1`. Most need a signed-in user; staff routes check the role.

**Flood and alerts**

```
GET   /emergency/flood-risk                   Current score for every zone
GET   /emergency/flood-history                Recent forecast snapshots
POST  /emergency/flood-prediction/trigger     Run the forecast now
GET   /emergency/alerts                       Active alerts
```

**SOS, roads and missing persons**

```
POST  /sos                                    Send an SOS with location
GET   /sos/active                             Open SOS calls (staff)
PUT   /sos/:id/acknowledge                    "Help is on the way"; tells the sender
PUT   /sos/:id/resolve                        Close an SOS; tells the sender
GET   /roads                                  Road closures
POST  /roads/closures                         Report a closure
PUT   /roads/closures/:id/clear               Reopen a road
GET   /missing                                Missing-person reports
PUT   /missing/:id/status                     Mark found; tells the family
```

**Civic and government**

```
GET   /civic/grievances                       Civic complaints
POST  /civic/grievances                       File a complaint, with photo
PATCH /civic/grievances/:id/status            Move a complaint along
GET   /government/camps                       Relief camps
PUT   /government/camps/:id                   Update headcount and supplies
GET   /government/briefing                    Situation briefing
POST  /volunteers                             Sign up as a volunteer
POST  /safety/reports/:id/confirm             Confirm someone else's safety report
```

### Live events (Socket.io)

| Event | Payload | Who listens |
| --- | --- | --- |
| `zone:flood-prediction` | `{ zoneId, alertLevel, riverStatus, summary }` | Dashboards and maps |
| `alert:new` | `{ id, severity, title, affectedArea, instructions }` | Everyone in the area |
| `sos:new` | `{ id, location, message, urgency }` | Responders and officials |
| `road:blockage` | `{ roadId, lat, lon, reason, alternativeRoute }` | Maps and routing |

## Project layout

```
client/            React app (GitHub Pages)
  src/i18n/        English/Hindi strings and the page translator
  scripts/         i18n phrase extractor
server/            Express API and forecast engine (Render)
  modules/         hydrology, satellite, terrain, alerts, ai
  prisma/          database schema
  test/            server tests
render.yaml        Render blueprint
DEPLOYMENT.md      Free hosting, step by step
```

## Licence

The source is public so it can be read and checked, but CivicaX is not open source. Copying,
redistributing or using it commercially needs written permission. See [LICENSE](./LICENSE).

For a pilot in your district, or to report a problem, open an
[issue](https://github.com/akshayjadhav237237-cmd/CivicaX/issues).
