CREATE TABLE IF NOT EXISTS slides (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  event_name TEXT NOT NULL,
  event_url TEXT,
  presented_on TEXT NOT NULL,
  cover_image TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO slides (title, url, event_name, event_url, presented_on, cover_image, tags) VALUES
  (
    'hidden="until-found"を使ってアクセシブルな折りたたみを実装する',
    'https://www.docswell.com/s/newt239/5JW6WX-introducing-hidden-until-found',
    '雑LT_study',
    'https://web-study.connpass.com/event/396644/',
    '2026-07-27',
    'https://bcdn.docswell.com/page/9J29VGGGER.jpg?width=640',
    '["アクセシビリティ","HTML","LT"]'
  ),
  (
    'WCAG 3の現在地',
    'https://www.docswell.com/s/newt239/53JXY8-wcag3-2026',
    'フロントエンドカンファレンス東京2026',
    'https://tokyo.fec.or.jp/2026/',
    '2026-12-05',
    'https://bcdn.docswell.com/page/GE5Z2V5574.jpg?width=640',
    '["アクセシビリティ","WCAG"]'
  );
