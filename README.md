# Google Sheet Report Generator (Standalone)

This small Node.js web app creates Google Sheets from submitted JSON using a Google Service Account.

## Overview
- Frontend: `public/index.html` — simple form to provide title, headers, and rows.
- Backend: `server.js` — Express server that uses `googleapis` and a service account key to create and populate a new spreadsheet.

## Setup
1. Create a Google Cloud Service Account and enable the Google Sheets API.
2. Download the JSON key and upload it to your Hostinger server (keep it private). Example path: `/home/username/propwire/web-report/service-account.json`.
3. Copy `.env.example` to `.env` and set `SERVICE_ACCOUNT_KEY_FILE` to the path of the uploaded key file.

4. Set `PROXY_URL` in `.env` to your corporate/hosting proxy. This app requires a proxy value to be set (for compliance with your scraping architecture).

## Install & Run

```bash
cd web-report
npm install
npm start
```

The app will be available at `http://your-server:PORT/`.

## Notes for Hostinger
- If you have SSH access, use it to upload the service account JSON and run the app with `pm2` or `node`.
- If you only have control panel access, check if Hostinger supports persistent Node.js processes on your plan.

### Running on Hostinger with SSH

1. Upload code and service account JSON via `scp` or `git`.
2. Install dependencies and start with `pm2` for persistence:

```bash
cd web-report
npm install
npx pm2 start server.js --name propwire-report --env production
```

### Running via Hostinger Control Panel

If your Hostinger plan supports Node.js apps in the control panel, configure the app to run `node server.js` and set environment variables (`SERVICE_ACCOUNT_KEY_FILE`, `PROXY_URL`, `PORT`) in the control panel.

## Security & Compliance
- Do not commit your service account JSON to version control.
- Review Propwire's terms of service and Google Sheets API quota limits.

## API
POST `/generate`
Body JSON: { title: string, headers: string[], rows: array[] }
Response: { success: true, url: string, jsonUrl: string, xlsxUrl: string }

## Authentication
This app uses a simple password-based session auth for the web UI. Set these environment variables in your `.env` or Hostinger control panel:

- `ADMIN_PASSWORD` — the password to access the UI.
- `SESSION_SECRET` — a long random string to sign session cookies.

Public endpoints:
- `/login` — login page.

Protected endpoints (require sign-in):
- `/` — the web UI
- `/generate` — create spreadsheet
- `/exports/*` — download generated exports

To log out, visit `/logout`.

## Using Hostinger MySQL
If you prefer Hostinger's managed MySQL instead of the default SQLite file, set the following in your `.env`:

- `DB_TYPE=mysql`
- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS`, `DB_NAME`

When using MySQL the app will create the required tables automatically. Ensure the provided MySQL user has CREATE and INSERT privileges for the target database.
