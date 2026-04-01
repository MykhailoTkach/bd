
-- СППР: Вибір банку для розміщення депозиту підприємства
-- База даних: MySQL 8.0+


CREATE DATABASE IF NOT EXISTS dss_bank_deposit
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

USE dss_bank_deposit;

-- Таблиця 1: Альтернативи (банки)

CREATE TABLE IF NOT EXISTS alternative (
  id          INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  name        VARCHAR(255)      NOT NULL,
  description TEXT,
  created_at  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_alternative_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- Таблиця 2: Критерії

CREATE TABLE IF NOT EXISTS criterion (
  id          INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  name        VARCHAR(255)      NOT NULL,
  type        ENUM('maximize','minimize') NOT NULL DEFAULT 'maximize',
  unit        VARCHAR(64),
  description TEXT,
  created_at  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_criterion_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- Таблиця 3: Оцінки

CREATE TABLE IF NOT EXISTS evaluation (
  alternative_id  INT UNSIGNED  NOT NULL,
  criterion_id    INT UNSIGNED  NOT NULL,
  value           DECIMAL(12,4) NOT NULL,
  updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (alternative_id, criterion_id),
  CONSTRAINT fk_eval_alt  FOREIGN KEY (alternative_id) REFERENCES alternative (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_eval_crit FOREIGN KEY (criterion_id)   REFERENCES criterion   (id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Індекс для вибірки всіх оцінок за критерієм
CREATE INDEX idx_eval_criterion ON evaluation (criterion_id);


-- SEED DATA — тестові дані


-- Альтернативи (банки)
INSERT INTO alternative (name, description) VALUES
  ('ПриватБанк',
   'Найбільший комерційний банк України. Державна власність з 2016 р. Розвинена мережа відділень та цифрових сервісів. Учасник ФГВФО.'),
  ('Ощадбанк',
   'Державний банк України зі 100% гарантією держави на вклади. Найнадійніший депозитарій для юридичних осіб. Консервативна ставка.'),
  ('Райффайзен Банк',
   'Дочірня структура австрійської Raiffeisen Bank International. Один з найбільших іноземних банків в Україні. Міжнародні стандарти.'),
  ('ПУМБ',
   'Перший Український Міжнародний Банк. Системний банк, входить до групи SCM. Активна програма депозитів для юридичних осіб.'),
  ('Укрсиббанк',
   'Дочірній банк французької групи BNP Paribas. Міжнародна репутація, сучасні digital-рішення для корпоративних клієнтів.');

-- Критерії
INSERT INTO criterion (name, type, unit, description) VALUES
  ('Річна відсоткова ставка',  'maximize', '%',      'Номінальна ставка доходності по депозиту у відсотках річних'),
  ('Надійність банку',         'maximize', 'бали',   'Комплексний рейтинг надійності за шкалою 1–10 (НБУ + міжнар. рейтинги)'),
  ('Мінімальна сума депозиту', 'minimize', 'тис. ₴', 'Мінімальна сума для відкриття депозиту для юридичних осіб'),
  ('Умови дострокового розірвання', 'maximize', 'бали', 'Гнучкість умов дострокового повернення коштів (1–10)'),
  ('Гарантування вкладу',      'maximize', 'бали',   'Рівень страхового захисту депозиту (ФГВФО + держ. гарантії)'),
  ('Вартість обслуговування',  'minimize', '₴/міс',  'Щомісячна комісія за обслуговування депозитного рахунку');

-- Матриця оцінок
-- alternative_id: 1=ПриватБанк, 2=Ощадбанк, 3=Райффайзен, 4=ПУМБ, 5=Укрсиббанк
-- criterion_id:   1=Ставка, 2=Надійність, 3=МінСума, 4=Дострокове, 5=Гарантування, 6=Обслуговування
INSERT INTO evaluation (alternative_id, criterion_id, value) VALUES
  -- ПриватБанк
  (1, 1, 14.50), (1, 2,  9.00), (1, 3,   1.00), (1, 4,  7.00), (1, 5, 10.00), (1, 6,   0.00),
  -- Ощадбанк
  (2, 1, 13.00), (2, 2, 10.00), (2, 3,   5.00), (2, 4,  6.00), (2, 5, 10.00), (2, 6,   0.00),
  -- Райффайзен
  (3, 1, 12.50), (3, 2,  8.00), (3, 3,  10.00), (3, 4,  9.00), (3, 5,  8.00), (3, 6, 500.00),
  -- ПУМБ
  (4, 1, 15.50), (4, 2,  7.00), (4, 3,   3.00), (4, 4,  8.00), (4, 5,  7.00), (4, 6, 200.00),
  -- Укрсиббанк
  (5, 1, 13.80), (5, 2,  7.00), (5, 3,   5.00), (5, 4,  7.00), (5, 5,  7.00), (5, 6, 300.00);


-- КОРИСНІ ЗАПИТИ (views)


-- Матриця оцінок у зведеному вигляді
CREATE OR REPLACE VIEW v_evaluation_matrix AS
SELECT
  a.id   AS alternative_id,
  a.name AS alternative_name,
  c.id   AS criterion_id,
  c.name AS criterion_name,
  c.type AS criterion_type,
  c.unit AS criterion_unit,
  e.value
FROM evaluation e
JOIN alternative a ON a.id = e.alternative_id
JOIN criterion   c ON c.id = e.criterion_id
ORDER BY a.id, c.id;

-- Зведена статистика по банках
CREATE OR REPLACE VIEW v_alternative_stats AS
SELECT
  a.id,
  a.name,
  COUNT(e.criterion_id)      AS evaluations_filled,
  (SELECT COUNT(*) FROM criterion) AS criteria_total,
  AVG(e.value)               AS avg_raw_value
FROM alternative a
LEFT JOIN evaluation e ON e.alternative_id = a.id
GROUP BY a.id, a.name;
