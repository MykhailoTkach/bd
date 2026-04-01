/* ════════════════════════════════════════════════════════════
   analytics.js — Аналітичний блок СППР
   Реалізує: SAW, TOPSIS, нормалізацію, ваги, ранжування
   ════════════════════════════════════════════════════════════ */

const Analytics = {
  /* ── Нормалізація матриці (min-max) ───────────────────────
     maximize: (x - min) / (max - min)
     minimize: (max - x) / (max - min)
  ──────────────────────────────────────────────────────────── */
  normalize(matrix, crits) {
    // matrix: { altId: { critId: value } }
    const norm = {};
    crits.forEach((c) => {
      const vals = Object.values(matrix).map((row) => Number(row[c.id] ?? 0));
      const mn = Math.min(...vals);
      const mx = Math.max(...vals);
      const range = mx - mn || 1; // захист від ділення на 0
      Object.keys(matrix).forEach((aid) => {
        norm[aid] = norm[aid] || {};
        const v = Number(matrix[aid][c.id] ?? 0);
        norm[aid][c.id] =
          c.type === "maximize" ? (v - mn) / range : (mx - v) / range;
      });
    });
    return norm;
  },

  /* ── SAW — Simple Additive Weighting ─────────────────────
     Score(i) = Σ w_j * norm(a_i, c_j)
  ──────────────────────────────────────────────────────────── */
  saw(alts, crits, matrix, weights) {
    const norm = this.normalize(matrix, crits);
    const totalW = crits.reduce((s, c) => s + (weights[c.id] || 1), 0);

    return alts
      .map((a) => {
        const score = crits.reduce((s, c) => {
          const w = (weights[c.id] || 1) / totalW;
          return s + w * (norm[a.id]?.[c.id] ?? 0);
        }, 0);
        return { id: a.id, name: a.name, score: +score.toFixed(4) };
      })
      .sort((a, b) => b.score - a.score);
  },

  /* ── TOPSIS ───────────────────────────────────────────────
     1. Нормалізація вектором (x / sqrt(Σx²))
     2. Зважена матриця: v_ij = w_j * r_ij
     3. Ідеальна A+ та анти-ідеальна A- точки
     4. Відстань до A+ та A-
     5. Відносна близькість: C_i = d- / (d+ + d-)
  ──────────────────────────────────────────────────────────── */
  topsis(alts, crits, matrix, weights) {
    const totalW = crits.reduce((s, c) => s + (weights[c.id] || 1), 0);

    // 1. Векторна нормалізація
    const norm = {};
    crits.forEach((c) => {
      const vals = alts.map((a) => Number(matrix[a.id]?.[c.id] ?? 0));
      const denom = Math.sqrt(vals.reduce((s, v) => s + v * v, 0)) || 1;
      alts.forEach((a) => {
        norm[a.id] = norm[a.id] || {};
        norm[a.id][c.id] = Number(matrix[a.id]?.[c.id] ?? 0) / denom;
      });
    });

    // 2. Зважена матриця
    const weighted = {};
    alts.forEach((a) => {
      weighted[a.id] = {};
      crits.forEach((c) => {
        const w = (weights[c.id] || 1) / totalW;
        weighted[a.id][c.id] = w * norm[a.id][c.id];
      });
    });

    // 3. Ідеальні точки
    const best = {},
      worst = {};
    crits.forEach((c) => {
      const vals = alts.map((a) => weighted[a.id][c.id]);
      best[c.id] =
        c.type === "maximize" ? Math.max(...vals) : Math.min(...vals);
      worst[c.id] =
        c.type === "maximize" ? Math.min(...vals) : Math.max(...vals);
    });

    // 4-5. Відстані та відносна близькість
    return alts
      .map((a) => {
        const dPlus = Math.sqrt(
          crits.reduce(
            (s, c) => s + (weighted[a.id][c.id] - best[c.id]) ** 2,
            0,
          ),
        );
        const dMinus = Math.sqrt(
          crits.reduce(
            (s, c) => s + (weighted[a.id][c.id] - worst[c.id]) ** 2,
            0,
          ),
        );
        const score = dPlus + dMinus > 0 ? dMinus / (dPlus + dMinus) : 0;
        return {
          id: a.id,
          name: a.name,
          score: +score.toFixed(4),
          dPlus: +dPlus.toFixed(4),
          dMinus: +dMinus.toFixed(4),
        };
      })
      .sort((a, b) => b.score - a.score);
  },

  /* ── Пояснення рішення ───────────────────────────────────
     Генерує текстове обґрунтування для топ-1 альтернативи
  ──────────────────────────────────────────────────────────── */
  explain(winner, rankings, crits, matrix, weights) {
    const totalW = crits.reduce((s, c) => s + (weights[c.id] || 1), 0);
    const topCrits = crits
      .map((c) => ({
        c,
        w: (weights[c.id] || 1) / totalW,
        val: Number(matrix[winner.id]?.[c.id] ?? 0),
      }))
      .sort((a, b) => b.w - a.w)
      .slice(0, 3);

    const rank = rankings.findIndex((r) => r.id === winner.id) + 1;
    const lines = [
      `Рекомендується: «${winner.name}» (рейтинг #${rank}, оцінка ${winner.score}).`,
      `Ключові переваги за критеріями:`,
      ...topCrits.map(
        ({ c, w, val }) =>
          `• ${c.name} (вага ${(w * 100).toFixed(0)}%) — значення ${val} ${c.unit || ""} [${c.type}]`,
      ),
    ];
    if (rankings.length > 1) {
      const second = rankings[1];
      lines.push(
        `Найближчий конкурент: «${second.name}» з оцінкою ${second.score} (+${(winner.score - second.score).toFixed(4)} різниця).`,
      );
    }
    return lines.join("\n");
  },
};
