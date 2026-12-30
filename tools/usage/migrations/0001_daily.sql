-- 利用者数の集計。1行 = ある日に開いた、同じ日に使い始めた、同じ種類の端末の人たち。1人ずつの行は作らない
CREATE TABLE daily (
  day TEXT NOT NULL,           -- 開いた日
  first TEXT NOT NULL,         -- 使い始めた日（day と同じなら新しい人）
  os TEXT NOT NULL,            -- ios / android / pc
  via TEXT NOT NULL,           -- home（ホーム画面から）/ browser
  users INTEGER NOT NULL,      -- 人数
  week_new INTEGER NOT NULL,   -- うち、その週に初めて開いた人数（足すと1週間の利用者数）
  month_new INTEGER NOT NULL,  -- うち、その月に初めて開いた人数（足すと1か月の利用者数）
  games INTEGER NOT NULL,      -- 前に開いてから打った対局の合計
  PRIMARY KEY (day, first, os, via)
) WITHOUT ROWID;
