const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../db');

function requireAdmin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: '请先登录' });
  if (req.session.user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  next();
}

function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: '请先登录' });
  next();
}

// 获取所有成员（仅返回非敏感字段）
router.get('/', requireLogin, (req, res) => {
  const users = db.prepare('SELECT id, username, display_name, role, created_at FROM users ORDER BY id').all();
  res.json(users);
});

// 新建成员（仅管理员）
router.post('/', requireAdmin, (req, res) => {
  const { username, password, display_name, role } = req.body;
  if (!username || !password || !display_name) return res.status(400).json({ error: '信息不完整' });
  try {
    const hash = bcrypt.hashSync(password, 10);
    const result = db.prepare('INSERT INTO users (username, password, display_name, role) VALUES (?, ?, ?, ?)')
      .run(username, hash, display_name, role || 'member');
    res.json({ ok: true, id: result.lastInsertRowid });
  } catch (e) {
    res.status(400).json({ error: '用户名已存在' });
  }
});

// 修改成员（仅管理员）
router.put('/:id', requireAdmin, (req, res) => {
  const { display_name, role, password } = req.body;
  if (password) {
    const hash = bcrypt.hashSync(password, 10);
    db.prepare('UPDATE users SET display_name=?, role=?, password=? WHERE id=?')
      .run(display_name, role, hash, req.params.id);
  } else {
    db.prepare('UPDATE users SET display_name=?, role=? WHERE id=?')
      .run(display_name, role, req.params.id);
  }
  res.json({ ok: true });
});

// 删除成员（仅管理员，不能删自己）
router.delete('/:id', requireAdmin, (req, res) => {
  if (parseInt(req.params.id) === req.session.user.id) {
    return res.status(400).json({ error: '不能删除自己' });
  }
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

module.exports = router;
