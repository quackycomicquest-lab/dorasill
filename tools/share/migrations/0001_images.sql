-- シェアした画像。送り主を表すものは入れない
CREATE TABLE images (
  n INTEGER PRIMARY KEY AUTOINCREMENT,  -- 預かった順。古いものから消すのに使う
  id TEXT NOT NULL UNIQUE,              -- ページのアドレスの番号（推測できない乱数）
  kind TEXT NOT NULL,                   -- challenge / result / rank
  day TEXT NOT NULL,                    -- 預かった日（UTC）
  jpeg TEXT NOT NULL                    -- 画像（JPEG を base64 にした文字）
);
CREATE INDEX images_day ON images (day);
