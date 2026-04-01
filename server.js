/**
 * СППР: Вибір банку для розміщення депозиту підприємства
 * Backend: Node.js + Express + mysql2
 *
 * Запуск:
 *   npm install express mysql2 cors
 *   node server.js
 */

const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ──────────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(express.static("public"));

// ── DB Pool ─────────────────────────────────────────────────
const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  user: process.env.DB_USER || "dss_user",
  password: process.env.DB_PASS || "dss_password123",
  database: process.env.DB_NAME || "dss_bank_deposit",
  waitForConnections: true,
  connectionLimit: 10,
});

// ── Helpers ─────────────────────────────────────────────────
const db = (sql, params = []) => pool.execute(sql, params);

function send(res, data) {
  res.json({ success: true, data });
}
function fail(res, msg, status = 400) {
  res.status(status).json({ success: false, error: msg });
}

// ── ALTERNATIVES ─────────────────────────────────────────────

// GET /api/alternatives
app.get("/api/alternatives", async (req, res) => {
  const [rows] = await db("SELECT * FROM alternative ORDER BY id");
  send(res, rows);
});

// GET /api/alternatives/:id
app.get("/api/alternatives/:id", async (req, res) => {
  const [rows] = await db("SELECT * FROM alternative WHERE id = ?", [
    req.params.id,
  ]);
  rows.length ? send(res, rows[0]) : fail(res, "Not found", 404);
});

// POST /api/alternatives
app.post("/api/alternatives", async (req, res) => {
  const { name, description } = req.body;
  if (!name?.trim()) return fail(res, "name is required");
  const [r] = await db(
    "INSERT INTO alternative (name, description) VALUES (?, ?)",
    [name.trim(), description?.trim() ?? ""],
  );
  const [rows] = await db("SELECT * FROM alternative WHERE id = ?", [
    r.insertId,
  ]);
  send(res, rows[0]);
});

// PUT /api/alternatives/:id
app.put("/api/alternatives/:id", async (req, res) => {
  const { name, description } = req.body;
  if (!name?.trim()) return fail(res, "name is required");
  await db("UPDATE alternative SET name = ?, description = ? WHERE id = ?", [
    name.trim(),
    description?.trim() ?? "",
    req.params.id,
  ]);
  const [rows] = await db("SELECT * FROM alternative WHERE id = ?", [
    req.params.id,
  ]);
  rows.length ? send(res, rows[0]) : fail(res, "Not found", 404);
});

// DELETE /api/alternatives/:id  (CASCADE видаляє оцінки)
app.delete("/api/alternatives/:id", async (req, res) => {
  await db("DELETE FROM alternative WHERE id = ?", [req.params.id]);
  send(res, { id: Number(req.params.id) });
});

// ── CRITERIA ─────────────────────────────────────────────────

app.get("/api/criteria", async (req, res) => {
  const [rows] = await db("SELECT * FROM criterion ORDER BY id");
  send(res, rows);
});

app.get("/api/criteria/:id", async (req, res) => {
  const [rows] = await db("SELECT * FROM criterion WHERE id = ?", [
    req.params.id,
  ]);
  rows.length ? send(res, rows[0]) : fail(res, "Not found", 404);
});

app.post("/api/criteria", async (req, res) => {
  const { name, type, unit, description } = req.body;
  if (!name?.trim()) return fail(res, "name is required");
  if (!["maximize", "minimize"].includes(type))
    return fail(res, "type must be maximize or minimize");
  const [r] = await db(
    "INSERT INTO criterion (name, type, unit, description) VALUES (?, ?, ?, ?)",
    [name.trim(), type, unit?.trim() ?? "", description?.trim() ?? ""],
  );
  const [rows] = await db("SELECT * FROM criterion WHERE id = ?", [r.insertId]);
  send(res, rows[0]);
});

app.put("/api/criteria/:id", async (req, res) => {
  const { name, type, unit, description } = req.body;
  if (!name?.trim()) return fail(res, "name is required");
  if (!["maximize", "minimize"].includes(type))
    return fail(res, "type must be maximize or minimize");
  await db(
    "UPDATE criterion SET name = ?, type = ?, unit = ?, description = ? WHERE id = ?",
    [
      name.trim(),
      type,
      unit?.trim() ?? "",
      description?.trim() ?? "",
      req.params.id,
    ],
  );
  const [rows] = await db("SELECT * FROM criterion WHERE id = ?", [
    req.params.id,
  ]);
  rows.length ? send(res, rows[0]) : fail(res, "Not found", 404);
});

app.delete("/api/criteria/:id", async (req, res) => {
  await db("DELETE FROM criterion WHERE id = ?", [req.params.id]);
  send(res, { id: Number(req.params.id) });
});

// ── EVALUATIONS ───────────────────────────────────────────────

// GET /api/evaluations  → матриця (all)
app.get("/api/evaluations", async (req, res) => {
  const [rows] = await db(`
    SELECT e.alternative_id, e.criterion_id, e.value,
           a.name AS alternative_name, c.name AS criterion_name,
           c.type AS criterion_type, c.unit AS criterion_unit
    FROM evaluation e
    JOIN alternative a ON a.id = e.alternative_id
    JOIN criterion   c ON c.id = e.criterion_id
    ORDER BY e.alternative_id, e.criterion_id
  `);
  send(res, rows);
});

// PUT /api/evaluations  → upsert single cell
app.put("/api/evaluations", async (req, res) => {
  const { alternative_id, criterion_id, value } = req.body;
  if (alternative_id == null || criterion_id == null || value == null)
    return fail(res, "alternative_id, criterion_id, value are required");
  await db(
    `
    INSERT INTO evaluation (alternative_id, criterion_id, value) VALUES (?, ?, ?)
    ON DUPLICATE KEY UPDATE value = VALUES(value)
  `,
    [alternative_id, criterion_id, value],
  );
  send(res, { alternative_id, criterion_id, value });
});

// PUT /api/evaluations/bulk  → масове збереження матриці
app.put("/api/evaluations/bulk", async (req, res) => {
  const { cells } = req.body; // [{ alternative_id, criterion_id, value }]
  if (!Array.isArray(cells) || !cells.length)
    return fail(res, "cells[] required");
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const { alt_id, crit_id, val } of cells) {
      await conn.execute(
        `
    INSERT INTO evaluation (alternative_id, criterion_id, value) VALUES (?, ?, ?)
    ON DUPLICATE KEY UPDATE value = VALUES(value)
  `,
        [alt_id, crit_id, val],
      );
    }
    await conn.commit();
    send(res, { saved: cells.length });
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
});

// ── ANALYTICS SERVICE STUB ────────────────────────────────────
/**
 * AnalyticsService — заглушка аналітичного модуля.
 * У наступній ітерації тут буде реалізовано методи зваженого
 * суми, нормалізації та ранжування (наприклад, метод TOPSIS або SAW).
 */
class AnalyticsService {
  // TODO: обчислення зваженої оцінки кожної альтернативи
  computeScores(alternatives, criteria, evaluations, weights) {
    return null;
  }

  // TODO: ранжування альтернатив
  rankAlternatives(scores) {
    return [];
  }

  // TODO: формування текстової рекомендації
  getRecommendation(rankings) {
    return null;
  }

  // TODO: нормалізація матриці (min-max або z-score)
  normalizeMatrix(matrix, criteria) {
    return null;
  }
}

// GET /api/analytics/status  — стан аналітичного модуля
app.get("/api/analytics/status", (_req, res) => {
  res.json({
    module: "AnalyticsService",
    status: "stub",
    methods: [
      "computeScores",
      "rankAlternatives",
      "getRecommendation",
      "normalizeMatrix",
    ],
    note: "Буде реалізовано в наступній ітерації. Методи повертають null.",
  });
});

// ── Error handler ────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ success: false, error: err.message });
});

app.listen(PORT, () => console.log(`DSS Bank API → http://localhost:${PORT}`));

module.exports = app;
