const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'data.db'));

db.exec(`
  PRAGMA journal_mode=WAL;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS defects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    defect_no TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    severity TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    owner TEXT,
    version TEXT,
    env TEXT DEFAULT '生产',
    description TEXT,
    created_by TEXT,
    created_at TEXT DEFAULT (datetime('now','localtime')),
    updated_at TEXT DEFAULT (datetime('now','localtime'))
  );
`);

// 兼容旧数据库：补加字段
try { db.exec('ALTER TABLE defects ADD COLUMN image TEXT'); } catch(e) {}
try { db.exec('ALTER TABLE defects ADD COLUMN images TEXT'); } catch(e) {}  // 多张图片 JSON 数组
try { db.exec('ALTER TABLE defects ADD COLUMN video_url TEXT'); } catch(e) {}

// 默认管理员账户 admin / admin123
const bcrypt = require('bcryptjs');
const existingAdmin = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
if (!existingAdmin) {
  const hash = bcrypt.hashSync('admin123', 10);
  db.prepare('INSERT INTO users (username, password, display_name, role) VALUES (?, ?, ?, ?)')
    .run('admin', hash, '管理员', 'admin');
  console.log('已创建默认管理员账户: admin / admin123');
}

module.exports = db;
