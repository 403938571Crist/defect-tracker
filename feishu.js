// 飞书机器人通知模块
const https = require('https');
const http = require('http');
const url = require('url');

// 飞书 Webhook URL（需要用户配置）
// 格式: https://open.feishu.cn/open-apis/bot/v2/hook/xxxxxxxxxxxx
let FEISHU_WEBHOOK_URL = null;

// 设置飞书 Webhook URL
function setWebhookUrl(webhookUrl) {
  FEISHU_WEBHOOK_URL = webhookUrl;
  console.log('✅ 飞书 Webhook 已配置');
}

// 获取当前配置的 Webhook URL
function getWebhookUrl() {
  return FEISHU_WEBHOOK_URL;
}

// 发送飞书消息
async function sendFeishuMessage(payload) {
  if (!FEISHU_WEBHOOK_URL) {
    console.log('⚠️ 飞书 Webhook 未配置，跳过通知');
    return { success: false, error: 'Webhook 未配置' };
  }

  return new Promise((resolve, reject) => {
    const parsedUrl = url.parse(FEISHU_WEBHOOK_URL);
    const client = parsedUrl.protocol === 'https:' ? https : http;
    
    const data = JSON.stringify(payload);
    
    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
      path: parsedUrl.path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length
      }
    };

    const req = client.request(options, (res) => {
      let responseData = '';
      
      res.on('data', (chunk) => {
        responseData += chunk;
      });
      
      res.on('end', () => {
        try {
          const result = JSON.parse(responseData);
          if (result.code === 0) {
            console.log('✅ 飞书通知发送成功');
            resolve({ success: true, data: result });
          } else {
            console.error('❌ 飞书通知发送失败:', result.msg);
            resolve({ success: false, error: result.msg });
          }
        } catch (e) {
          console.error('❌ 飞书响应解析失败:', e);
          resolve({ success: false, error: e.message });
        }
      });
    });

    req.on('error', (error) => {
      console.error('❌ 飞书请求失败:', error);
      resolve({ success: false, error: error.message });
    });

    req.write(data);
    req.end();
  });
}

// 发送新缺陷通知
async function notifyNewDefect(defect) {
  const statusMap = {
    'open': '待处理',
    'prog': '处理中',
    'rev': '待验证',
    'done': '已关闭'
  };
  
  const categoryMap = {
    'sw': 'MRT-3000',
    'hw': '硬件设备故障',
    'web-i': '内部管理系统',
    'web-c': '客户平台'
  };

  const severityColor = {
    '严重': 'red',
    '高': 'orange',
    '中': 'blue',
    '低': 'grey'
  };

  const payload = {
    msg_type: 'interactive',
    card: {
      config: {
        wide_screen_mode: true
      },
      header: {
        title: {
          tag: 'plain_text',
          content: '🐛 新缺陷报告'
        },
        template: severityColor[defect.severity] || 'blue'
      },
      elements: [
        {
          tag: 'div',
          fields: [
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**缺陷编号:**\n${defect.defect_no}`
              }
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**状态:**\n${statusMap[defect.status] || defect.status}`
              }
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**分类:**\n${categoryMap[defect.category] || defect.category}`
              }
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**严重度:**\n${defect.severity}`
              }
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**负责人:**\n${defect.owner || '未分配'}`
              }
            },
            {
              is_short: true,
              text: {
                tag: 'lark_md',
                content: `**创建人:**\n${defect.created_by}`
              }
            }
          ]
        },
        {
          tag: 'hr'
        },
        {
          tag: 'div',
          text: {
            tag: 'lark_md',
            content: `**标题:** ${defect.title}`
          }
        },
        {
          tag: 'div',
          text: {
            tag: 'lark_md',
            content: `**描述:**\n${defect.description || '无描述'}`
          }
        }
      ]
    }
  };

  // 如果有图片，添加图片链接
  if (defect.images) {
    try {
      const images = JSON.parse(defect.images);
      if (images && images.length > 0) {
        payload.card.elements.push({
          tag: 'hr'
        });
        payload.card.elements.push({
          tag: 'div',
          text: {
            tag: 'lark_md',
            content: `**截图:** ${images.length} 张`
          }
        });
      }
    } catch (e) {
      // 忽略解析错误
    }
  }

  return await sendFeishuMessage(payload);
}

// 发送状态变更通知
async function notifyStatusChange(defect, oldStatus, newStatus) {
  const statusMap = {
    'open': '待处理',
    'prog': '处理中',
    'rev': '待验证',
    'done': '已关闭'
  };

  const payload = {
    msg_type: 'text',
    content: {
      text: `📢 缺陷状态变更\n\n编号: ${defect.defect_no}\n标题: ${defect.title}\n\n状态: ${statusMap[oldStatus]} → ${statusMap[newStatus]}\n负责人: ${defect.owner || '未分配'}\n\n更新时间: ${new Date().toLocaleString('zh-CN')}`
    }
  };

  return await sendFeishuMessage(payload);
}

// 发送分配通知
async function notifyAssigned(defect, oldOwner) {
  if (oldOwner === defect.owner) return; // 负责人没变

  const payload = {
    msg_type: 'text',
    content: {
      text: `📌 缺陷分配变更\n\n编号: ${defect.defect_no}\n标题: ${defect.title}\n\n负责人: ${oldOwner || '未分配'} → ${defect.owner || '未分配'}\n\n更新时间: ${new Date().toLocaleString('zh-CN')}`
    }
  };

  return await sendFeishuMessage(payload);
}

module.exports = {
  setWebhookUrl,
  getWebhookUrl,
  notifyNewDefect,
  notifyStatusChange,
  notifyAssigned,
  sendFeishuMessage
};
