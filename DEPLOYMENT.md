# UNO TV Alumni Map — Deployment Guide

## Package contents
- `index.html`, `styles.css`, `app.js`: fullscreen animated lobby player.
- `alumni.json`: **PUBLIC** display-only JSON feed. Includes fictional demonstration profiles; replace before public launch.
- `UNO_TV_Alumni_Database.xlsx`: private Excel template with `AlumniTable`.
- `assets/canva-background.png` (optional): Canva-exported 1920x1080 branded background.

## Step 1: Test locally
From the folder containing `index.html`, run `python3 -m http.server 8000` and open `http://localhost:8000` in a browser. Do not open `index.html` directly from Finder because browsers restrict local JSON fetches. Internet access is needed for the Leaflet map library and basemap tiles. Use browser fullscreen mode. Demo names are fictional.

## Step 2: Prepare Excel in Microsoft 365
1. Upload `UNO_TV_Alumni_Database.xlsx` to a private OneDrive for Business or SharePoint document library.
2. Open it in Excel Online. The directory is formatted as a table named **AlumniTable**.
3. Replace demonstration rows. Enter decimal latitude and longitude, e.g. Omaha 41.2565, -95.9345. Use verified current professional locations, not private home addresses.
4. Set **Published** = `Yes` only for records approved for public display. Add public HTTPS headshot URLs only with permission.
5. Keep the workbook private; **never** publish the XLSX or its SharePoint sharing link as a public feed.

## Step 3: Publish approved data from Power Automate
Recommended Microsoft 365 flow: **Recurrence (every 15 minutes)** → **Excel Online (Business): List rows present in a table** (select `AlumniTable`, enable pagination if needed) → **Filter array** (`Published` equals `Yes`) → **Select** (map to the public JSON schema below) → **Compose** the JSON payload → **Publish** to the hosting repository's `alumni.json`.

Use the following JSON keys in the `Select` mapping, with the corresponding Excel columns:

| JSON key | Excel column |
|---|---|
| id | ID |
| name | Full Name |
| year | Graduation Year |
| city | City |
| state | State |
| country | Country |
| latitude | Latitude |
| longitude | Longitude |
| employer | Employer |
| role | Job Title |
| industry | Industry |
| highlight | Career Highlight |
| headshot | Headshot URL |
| featured | Featured (`Yes` → true) |
| published | Published (`Yes` → true) |
| order | Display Order |

The output file must be an object of this form:

```json
{"settings":{"overviewSeconds":8,"spotlightSeconds":12,"transitionSeconds":2,"refreshMinutes":15,"shuffle":true},"alumni":[{"id":"001","name":"Approved Alum","year":"2018","city":"Omaha","state":"NE","country":"USA","latitude":41.2565,"longitude":-95.9345,"employer":"Example","role":"Producer","industry":"Television","highlight":"Public bio","headshot":"","featured":false,"published":true,"order":1}]}
```

**Publishing adapter:** Power Automate's Excel connector does not itself update GitHub Pages. One option is a Power Automate **HTTP** action calling the GitHub Contents API `PUT /repos/{owner}/{repo}/contents/alumni.json`, with a fine-grained GitHub token restricted to this repository (Contents: read/write). The request must include the existing file SHA and a Base64-encoded UTF-8 JSON body, so use a preliminary GET to retrieve the SHA and `base64(string(outputs('Compose')))` for content. This HTTP connector may require a **premium Power Automate license**. Secure the token in an approved secret store/connection, restrict flow access, and never include it in the webpage or JSON. Another option is an approved Azure Function/Logic App that reads Excel via Microsoft Graph and publishes the JSON. Have your Microsoft 365 administrator approve the integration and license model. Do not place a raw OneDrive access token in browser code.

For initial deployment you can manually replace `alumni.json` to test without configuring Power Automate. Full Excel automation begins only after the publishing flow is connected and tested.

## Step 4: Host the webpage
1. Create a GitHub repository for the **public display files only**. Do not upload the private Excel workbook, `build.py`, or credentials.
2. Upload `index.html`, `styles.css`, `app.js`, `alumni.json`, and optional `assets/canva-background.png`.
3. In repository Settings → Pages, publish from the main branch/root (or deploy using an approved static hosting service).
4. Open the published HTTPS address on the lobby monitor. Set the browser or signage player to kiosk/fullscreen and enable automatic restart on reboot.
5. Confirm remote map tiles load, text is readable from lobby viewing distance, and playback runs for at least an hour without interruption.

## Step 5: Canva branding
In Canva, create a 1920×1080 design using your approved UNO TV brand assets. Export a background-only PNG (no alumni text or photos baked in) as `assets/canva-background.png`. The HTML overlays all live data, profile text, and map markers. Edit `styles.css` to adjust brand colors, logo typography, or positioning. Do not distribute proprietary brand assets unless authorized.

## Playback and updates
The display shows a national overview for 8 seconds, then each profile for 12 seconds, with a 2-second transition. After the last alum it starts a new cycle. New JSON is checked every 15 minutes; it is applied at the next overview, avoiding interruption. If the fetch fails, the last successfully loaded dataset stays in memory. A full browser restart without network access does not preserve the feed; for 24/7 signage, configure reliable networking and optionally a local caching service worker after validating your organization's policy.

## Operational cautions
- **Privacy:** only publish approved names, public professional locations, approved photos and highlights. No personal addresses or contact details.
- **Map availability:** Leaflet and Carto map tiles require Internet. Verify the tile provider's terms, attribution requirements and suitability for production signage. The provided CSS hides map controls; add a visible attribution label before production deployment or choose a licensed basemap provider.
- **Security:** GitHub Pages JSON is public. Treat every field as public information.
- **Testing:** test a real Excel edit, publication of new JSON, and screen update end-to-end. This package does not automatically create the Power Automate flow in your tenant.
