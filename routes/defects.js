const express = require('express');
const router = express.Router();
const db = require('../db');
const feishu = require('../feishu');

function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).json({ error: '请先登录' });
  next();
}

// 飞书配置（仅管理员）
router.get('/config/feishu', requireLogin, (req, res) => {
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ error: '需要管理员权限' });
  }
  res.json({ webhookUrl: feishu.getWebhookUrl() });
});

router.post('/config/feishu', requireLogin, (req, res) => {
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ error: '需要管理员权限' });
  }
  const { webhookUrl } = req.body;
  feishu.setWebhookUrl(webhookUrl);
  res.json({ ok: true });
});

// 测试飞书通知（仅管理员）
router.post('/config/feishu/test', requireLogin, async (req, res) => {
  if (req.session.user.role !== 'admin') {
    return res.status(403).json({ error: '需要管理员权限' });
  }
  const result = await feishu.sendFeishuMessage({
    msg_type: 'text',
    content: {
      text: `🧪 飞书通知测试\n\n这是一条测试消息\n发送时间: ${new Date().toLocaleString('zh-CN')}\n\n如果收到此消息，说明飞书配置正确！`
    }
  });
  if (result.success) {
    res.json({ ok: true, message: '测试消息已发送' });
  } else {
    res.status(500).json({ error: result.error || '发送失败' });
  }
});

function nextDefectNo() {
  const row = db.prepare("SELECT defect_no FROM defects ORDER BY id DESC LIMIT 1").get();
  if (!row) return 'D-001';
  const n = parseInt(row.defect_no.split('-')[1]) + 1;
  return 'D-' + String(n).padStart(3, '0');
}

// 查询缺陷列表
router.get('/', requireLogin, (req, res) => {
  let sql = 'SELECT * FROM defects WHERE 1=1';
  const params = [];
  if (req.query.category) { sql += ' AND category=?'; params.push(req.query.category); }
  if (req.query.severity)  { sql += ' AND severity=?';  params.push(req.query.severity); }
  if (req.query.status)    { sql += ' AND status=?';    params.push(req.query.status); }
  if (req.query.q)         { sql += ' AND (title LIKE ? OR defect_no LIKE ? OR owner LIKE ?)'; const kw='%'+req.query.q+'%'; params.push(kw,kw,kw); }
  sql += ' ORDER BY id DESC';
  res.json(db.prepare(sql).all(...params));
});

// 新建缺陷
router.post('/', requireLogin, async (req, res) => {
  const { title, category, severity, status, owner, version, env, description, image, images, video_url } = req.body;
  if (!title || !category) return res.status(400).json({ error: '标题和分类必填' });
  const no = nextDefectNo();
  // 兼容单张图片和多张图片
  let imagesJson = null;
  if (images && Array.isArray(images) && images.length > 0) {
    imagesJson = JSON.stringify(images);
  } else if (image) {
    imagesJson = JSON.stringify([image]);
  }
  const created_by = req.session.user.display_name;
  const result = db.prepare(`INSERT INTO defects (defect_no,title,category,severity,status,owner,version,env,description,created_by,image,images,video_url)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(no, title, category, severity||'中', status||'open', owner||'', version||'', env||'生产', description||'', created_by, image||null, imagesJson, video_url||null);
  
  // 发送飞书通知
  const newDefect = {
    defect_no: no,
    title,
    category,
    severity: severity || '中',
    status: status || 'open',
    owner: owner || '',
    description: description || '',
    created_by,
    images: imagesJson
  };
  await feishu.notifyNewDefect(newDefect);
  
  res.json({ ok: true, id: result.lastInsertRowid, defect_no: no });
});

// 更新缺陷
router.put('/:id', requireLogin, async (req, res) => {
  const { title, category, severity, status, owner, version, env, description, image, images, video_url } = req.body;
  const user = req.session.user;
  
  // 获取原缺陷信息
  const existing = db.prepare('SELECT * FROM defects WHERE id=?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: '缺陷不存在' });
  
  // 开发人员权限限制：只能改负责人和状态（不能改为已关闭）
  let finalTitle = title;
  let finalCategory = category;
  let finalSeverity = severity;
  let finalStatus = status;
  let finalOwner = owner;
  let finalVersion = version;
  let finalEnv = env;
  let finalDescription = description;
  let finalImage = image;
  let finalImages = images;
  let finalVideoUrl = video_url;
  
  if (user.role === 'developer') {
    // 开发人员不能改为已关闭
    if (status === 'done') {
      return res.status(403).json({ error: '开发人员无法关闭缺陷，请联系管理员或技术支持' });
    }
    // 开发人员只能改 owner 和 status，其他字段保持原值
    finalTitle = existing.title;
    finalCategory = existing.category;
    finalSeverity = existing.severity;
    finalVersion = existing.version;
    finalEnv = existing.env;
    finalDescription = existing.description;
    finalImage = existing.image;
    finalImages = existing.images;
    finalVideoUrl = existing.video_url;
  }
  
  // 兼容单张图片和多张图片
  let imagesJson = null;
  if (finalImages && Array.isArray(finalImages) && finalImages.length > 0) {
    imagesJson = JSON.stringify(finalImages);
  } else if (finalImage) {
    imagesJson = JSON.stringify([finalImage]);
  }
  
  db.prepare(`UPDATE defects SET title=?,category=?,severity=?,status=?,owner=?,version=?,env=?,description=?,image=?,images=?,video_url=?,updated_at=datetime('now','localtime') WHERE id=?`)
    .run(finalTitle, finalCategory, finalSeverity, finalStatus, finalOwner, finalVersion, finalEnv, finalDescription, finalImage||null, imagesJson, finalVideoUrl||null, req.params.id);
  
  // 发送飞书通知（状态变更或负责人变更）
  if (existing.status !== finalStatus) {
    await feishu.notifyStatusChange(existing, existing.status, finalStatus);
  }
  if (existing.owner !== finalOwner) {
    const updatedDefect = { ...existing, owner: finalOwner };
    await feishu.notifyAssigned(updatedDefect, existing.owner);
  }
  
  res.json({ ok: true });
});

// 删除缺陷（仅管理员）
router.delete('/:id', requireLogin, (req, res) => {
  if (req.session.user.role !== 'admin') return res.status(403).json({ error: '需要管理员权限' });
  db.prepare('DELETE FROM defects WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

// 导出 CSV
router.get('/export/csv', requireLogin, (req, res) => {
  const rows = db.prepare('SELECT * FROM defects ORDER BY id DESC').all();
  const catMap = { sw:'恢复工具Bug', hw:'硬件设备故障', 'web-i':'内部管理系统', 'web-c':'客户平台' };
  const stMap  = { open:'待处理', prog:'处理中', rev:'待验证', done:'已关闭' };
  const header = ['编号','标题','分类','严重度','状态','负责人','影响版本','发现环境','描述','创建人','创建时间','更新时间'];
  const lines  = [header.join(',')];
  for (const r of rows) {
    lines.push([
      r.defect_no,
      `"${(r.title||'').replace(/"/g,'""')}"`,
      catMap[r.category] || r.category,
      r.severity,
      stMap[r.status] || r.status,
      r.owner,
      r.version,
      r.env,
      `"${(r.description||'').replace(/"/g,'""').replace(/\n/g,' ')}"`,
      r.created_by,
      r.created_at,
      r.updated_at
    ].join(','));
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="defects_${new Date().toISOString().slice(0,10)}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n')); // BOM for Excel
});

module.exports = router;
