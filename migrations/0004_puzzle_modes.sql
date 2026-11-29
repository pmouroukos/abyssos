-- All editions saved by the Greek pilot used the practice question bank.
ALTER TABLE puzzles RENAME TO pilot_editions;
CREATE TABLE puzzles (
  date TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('daily','practice')),
  day_number INTEGER NOT NULL,
  source TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(date, mode)
);
INSERT INTO puzzles(date, mode, day_number, source, content, updated_at)
  SELECT date, 'practice', day_number, source, content, updated_at FROM pilot_editions;
UPDATE runs SET mode='practice' WHERE mode='daily';
DROP TABLE pilot_editions;
