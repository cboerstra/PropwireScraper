const path = require('path');
const fs = require('fs');

const DB_TYPE = (process.env.DB_TYPE || 'sqlite').toLowerCase();

if (DB_TYPE === 'mysql') {
  // MySQL / Hostinger
  const mysql = require('mysql2/promise');
  const DB_HOST = process.env.DB_HOST || 'localhost';
  const DB_PORT = process.env.DB_PORT ? parseInt(process.env.DB_PORT, 10) : 3306;
  const DB_USER = process.env.DB_USER || 'root';
  const DB_PASS = process.env.DB_PASS || '';
  const DB_NAME = process.env.DB_NAME || 'propwire';

  let pool;
  async function init() {
    pool = await mysql.createPool({ host: DB_HOST, port: DB_PORT, user: DB_USER, password: DB_PASS, database: DB_NAME, waitForConnections: true, connectionLimit: 10 });
    // create tables if not exist
    await pool.query(`CREATE TABLE IF NOT EXISTS reports (
      id INT AUTO_INCREMENT PRIMARY KEY,
      title TEXT,
      spreadsheet_url TEXT,
      json_path TEXT,
      xlsx_path TEXT,
      headers TEXT,
      created_at BIGINT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await pool.query(`CREATE TABLE IF NOT EXISTS report_rows (
      id INT AUTO_INCREMENT PRIMARY KEY,
      report_id INT,
      row_json LONGTEXT,
      created_at BIGINT,
      INDEX (report_id),
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  }

  async function saveReport({ title, spreadsheetUrl, jsonPath, xlsxPath, headers = [], rows = [] }) {
    if (!pool) await init();
    const now = Date.now();
    const [result] = await pool.query('INSERT INTO reports (title, spreadsheet_url, json_path, xlsx_path, headers, created_at) VALUES (?, ?, ?, ?, ?, ?)', [title, spreadsheetUrl, jsonPath, xlsxPath, JSON.stringify(headers || []), now]);
    const reportId = result.insertId;
    if (rows && rows.length) {
      const insertRowSql = 'INSERT INTO report_rows (report_id, row_json, created_at) VALUES (?, ?, ?)';
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        for (const r of rows) {
          await conn.query(insertRowSql, [reportId, JSON.stringify(r), now]);
        }
        await conn.commit();
      } catch (e) {
        await conn.rollback();
        throw e;
      } finally {
        conn.release();
      }
    }
    return reportId;
  }

  async function getReport(id) {
    if (!pool) await init();
    const [rows] = await pool.query('SELECT * FROM reports WHERE id = ? LIMIT 1', [id]);
    if (!rows || rows.length === 0) return null;
    const report = rows[0];
    report.headers = JSON.parse(report.headers || '[]');
    const [rrows] = await pool.query('SELECT row_json FROM report_rows WHERE report_id = ? ORDER BY id', [id]);
    report.rows = rrows.map(r => JSON.parse(r.row_json));
    return report;
  }

  module.exports = { saveReport, getReport, init, type: 'mysql' };

} else {
  // default: sqlite local file (pure JS — no native compilation needed)
  const initSqlJs = require('sql.js');
  const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data', 'reports.db');
  // ensure directory exists
  try { fs.mkdirSync(path.dirname(DB_FILE), { recursive: true }); } catch (e) {}

  let db;
  function getDb() {
    if (db) return db;
    throw new Error('SQLite not initialized yet — call init() first');
  }

  function persist() {
    const data = getDb().export();
    fs.writeFileSync(DB_FILE, Buffer.from(data));
  }

  async function init() {
    const SQL = await initSqlJs();
    if (fs.existsSync(DB_FILE)) {
      const fileBuffer = fs.readFileSync(DB_FILE);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }

    db.run(`CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      spreadsheet_url TEXT,
      json_path TEXT,
      xlsx_path TEXT,
      headers TEXT,
      created_at INTEGER
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS report_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_id INTEGER,
      row_json TEXT,
      created_at INTEGER,
      FOREIGN KEY(report_id) REFERENCES reports(id)
    )`);
    persist();
  }

  // Auto-init on load
  const ready = init();

  function saveReport({ title, spreadsheetUrl, jsonPath, xlsxPath, headers = [], rows = [] }) {
    const now = Date.now();
    const d = getDb();
    d.run(`INSERT INTO reports (title, spreadsheet_url, json_path, xlsx_path, headers, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      [title, spreadsheetUrl, jsonPath, xlsxPath, JSON.stringify(headers || []), now]);
    const reportId = d.exec('SELECT last_insert_rowid() AS id')[0].values[0][0];

    if (rows && rows.length) {
      for (const r of rows) {
        d.run(`INSERT INTO report_rows (report_id, row_json, created_at) VALUES (?, ?, ?)`,
          [reportId, JSON.stringify(r), now]);
      }
    }
    persist();
    return reportId;
  }

  function getReport(id) {
    const d = getDb();
    const results = d.exec('SELECT * FROM reports WHERE id = ? LIMIT 1', [id]);
    if (!results.length || !results[0].values.length) return null;
    const cols = results[0].columns;
    const vals = results[0].values[0];
    const report = {};
    cols.forEach((c, i) => report[c] = vals[i]);
    report.headers = JSON.parse(report.headers || '[]');
    const rowResults = d.exec('SELECT row_json FROM report_rows WHERE report_id = ? ORDER BY id', [id]);
    report.rows = rowResults.length ? rowResults[0].values.map(r => JSON.parse(r[0])) : [];
    return report;
  }

  module.exports = { saveReport, getReport, init, ready, dbFile: DB_FILE, type: 'sqlite' };
}
