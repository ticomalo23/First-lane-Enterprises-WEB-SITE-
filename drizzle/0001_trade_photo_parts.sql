CREATE TABLE IF NOT EXISTS trade_photo_parts (
  photo_key TEXT NOT NULL,
  part INTEGER NOT NULL CHECK (part IN (0, 1)),
  mime_type TEXT NOT NULL,
  body BLOB NOT NULL,
  PRIMARY KEY (photo_key, part)
);
