const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const { google } = require('googleapis');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// sessions
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  console.error('Error: SESSION_SECRET must be set in environment. Exiting.');
  process.exit(1);
}
app.use(session({
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { secure: false }
}));

const KEY_FILE = process.env.SERVICE_ACCOUNT_KEY_FILE;
const PROXY_URL = process.env.PROXY_URL;
const EXPORTS_DIR = process.env.EXPORTS_DIR || path.join(__dirname, 'exports');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

if (PROXY_URL) {
  // Export proxy env vars so downstream libraries (googleapis, request libs) use the proxy
  process.env.HTTP_PROXY = PROXY_URL;
  process.env.HTTPS_PROXY = PROXY_URL;
  console.log('Proxy enabled');
} else {
  console.log('No PROXY_URL set — running without proxy');
}

if (!ADMIN_PASSWORD) {
  console.error('Error: ADMIN_PASSWORD must be set in environment. Exiting.');
  process.exit(1);
}

if (!KEY_FILE) console.warn('Warning: SERVICE_ACCOUNT_KEY_FILE not set in environment');

// ensure exports directory exists
try { fs.mkdirSync(EXPORTS_DIR, { recursive: true }); } catch (e) {}

const auth = new google.auth.GoogleAuth({
  keyFile: KEY_FILE,
  scopes: ['https://www.googleapis.com/auth/spreadsheets']
});

// database
const db = require('./db');

async function createSpreadsheet(title, values) {
  const client = await auth.getClient();
  const sheets = google.sheets({ version: 'v4', auth: client });
  const createRes = await sheets.spreadsheets.create({
    requestBody: { properties: { title } }
  });
  const spreadsheetId = createRes.data.spreadsheetId;
  await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: 'Sheet1!A1',
    valueInputOption: 'RAW',
    requestBody: { values }
  });
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
}

// Simple auth middleware
function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) return next();
  // allow XHR JSON login attempts to get 401 for nicer client-side handling
  if (req.xhr || req.headers.accept && req.headers.accept.indexOf('application/json') !== -1) {
    return res.status(401).json({ success: false, error: 'Unauthorized' });
  }
  return res.redirect('/login');
}

app.post('/generate', requireAuth, async (req, res) => {
  try {
    const { title = 'Report', headers = [], rows = [] } = req.body;
    const values = [];
    if (headers && headers.length) values.push(headers);
    if (Array.isArray(rows)) rows.forEach(r => values.push(r));
    const url = await createSpreadsheet(title, values);
    // save JSON export
    const timestamp = Date.now();
    const baseName = `${title.replace(/[^a-z0-9_-]/gi, '_')}_${timestamp}`;
    const jsonPath = path.join(EXPORTS_DIR, `${baseName}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify({ title, headers, rows }, null, 2), 'utf8');

    // create XLSX export
    const ws = XLSX.utils.aoa_to_sheet(values);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    const xlsxPath = path.join(EXPORTS_DIR, `${baseName}.xlsx`);
    XLSX.writeFile(wb, xlsxPath);

    const jsonUrl = `/exports/${path.basename(jsonPath)}`;
    const xlsxUrl = `/exports/${path.basename(xlsxPath)}`;

    // save report metadata + rows to DB
    try {
      const reportId = db.saveReport({
        title,
        spreadsheetUrl: url,
        jsonPath: jsonPath,
        xlsxPath: xlsxPath,
        headers,
        rows
      });
      res.json({ success: true, url, jsonUrl, xlsxUrl, reportId });
    } catch (e) {
      console.error('DB save failed', e);
      res.json({ success: true, url, jsonUrl, xlsxUrl });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// serve exports with auth
app.get('/exports/:file', requireAuth, (req, res) => {
  const file = req.params.file;
  const full = path.join(EXPORTS_DIR, file);
  if (fs.existsSync(full)) return res.sendFile(full);
  return res.status(404).send('Not found');
});

// login routes
app.get('/login', (req, res) => {
  return res.sendFile(path.join(__dirname, 'public', 'login.html'));
});

app.post('/login', (req, res) => {
  const password = req.body.password || req.body.pass;
  if (password && password === ADMIN_PASSWORD) {
    req.session.authenticated = true;
    return res.json({ success: true });
  }
  return res.status(401).json({ success: false, error: 'Invalid credentials' });
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// serve main UI with auth
app.get('/', requireAuth, (req, res) => {
  return res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;

async function start() {
  if (db.ready) await db.ready;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}
start();
