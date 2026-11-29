-- A per-run snapshot keeps editorial previews separate from published editions.
ALTER TABLE runs ADD COLUMN local_preview TEXT;
