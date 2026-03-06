const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const safeName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const id = crypto.randomUUID();
    cb(null, `${id}__${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 1024 * 1024 * 1024 * 2, // 2GB
  },
});

function getLocalIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return 'localhost';
}

function listFiles() {
  const files = fs.readdirSync(uploadDir).map((storedName) => {
    const splitIndex = storedName.indexOf('__');
    const id = splitIndex >= 0 ? storedName.slice(0, splitIndex) : storedName;
    const originalName = splitIndex >= 0 ? storedName.slice(splitIndex + 2) : storedName;
    const fullPath = path.join(uploadDir, storedName);
    const stat = fs.statSync(fullPath);
    return {
      id,
      storedName,
      originalName,
      size: stat.size,
      modified: stat.mtimeMs,
    };
  });

  return files.sort((a, b) => b.modified - a.modified);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unitIndex = -1;
  do {
    value /= 1024;
    unitIndex++;
  } while (value >= 1024 && unitIndex < units.length - 1);
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2)} ${units[unitIndex]}`;
}

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.get('/', (_req, res) => {
  const files = listFiles();
  const ip = getLocalIp();

  const fileCards = files.length
    ? files
        .map(
          (file) => `
            <div class="file-card">
              <div>
                <div class="file-name">${escapeHtml(file.originalName)}</div>
                <div class="file-meta">${formatBytes(file.size)}</div>
              </div>
              <div class="actions">
                <a class="btn" href="/download/${file.id}">다운로드</a>
                <button class="btn danger" onclick="deleteFile('${file.id}')">삭제</button>
              </div>
            </div>
          `
        )
        .join('')
    : '<div class="empty">아직 업로드된 파일이 없음</div>';

  res.send(`
    <!DOCTYPE html>
    <html lang="ko">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>PC ↔ 폰 파일 전송</title>
      <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"></script>
      <style>
        * { box-sizing: border-box; }
        body {
          margin: 0;
          font-family: Arial, sans-serif;
          background: #111827;
          color: #f9fafb;
        }
        .wrap {
          max-width: 900px;
          margin: 0 auto;
          padding: 24px;
        }
        .card {
          background: #1f2937;
          border: 1px solid #374151;
          border-radius: 18px;
          padding: 20px;
          margin-bottom: 18px;
          box-shadow: 0 10px 25px rgba(0,0,0,0.25);
        }
        h1, h2 { margin-top: 0; }
        .url-box {
          word-break: break-all;
          background: #0f172a;
          padding: 12px;
          border-radius: 12px;
          border: 1px solid #334155;
          margin-top: 10px;
        }
        form {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        input[type="file"] {
          background: #0f172a;
          color: #f9fafb;
          border: 1px solid #334155;
          border-radius: 12px;
          padding: 12px;
        }
        button, .btn {
          background: #2563eb;
          color: white;
          border: none;
          border-radius: 12px;
          padding: 12px 16px;
          cursor: pointer;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
        }
        .btn.danger, button.danger { background: #dc2626; }
        .file-card {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: center;
          padding: 14px;
          border-radius: 14px;
          background: #111827;
          border: 1px solid #374151;
          margin-bottom: 10px;
        }
        .file-name {
          font-weight: bold;
          word-break: break-all;
        }
        .file-meta {
          margin-top: 6px;
          color: #9ca3af;
          font-size: 13px;
        }
        .actions {
          display: flex;
          gap: 8px;
          flex-shrink: 0;
        }
        .empty {
          color: #9ca3af;
          text-align: center;
          padding: 24px;
        }
        .tip {
          color: #cbd5e1;
          line-height: 1.6;
        }
        #qrcode {
          margin-top: 14px;
          background: white;
          width: fit-content;
          padding: 12px;
          border-radius: 12px;
        }
        @media (max-width: 640px) {
          .file-card {
            flex-direction: column;
            align-items: stretch;
          }
          .actions {
            width: 100%;
          }
          .actions .btn, .actions button {
            flex: 1;
          }
        }
      </style>
    </head>
    <body>
      <div class="wrap">
        <div class="card">
          <h1>PC ↔ 폰 파일 전송</h1>
          <div class="tip">
            같은 와이파이에 연결된 폰에서 아래 주소로 접속하면 파일 업로드/다운로드 가능함.<br />
            주소를 직접 입력하거나 QR 찍어서 접속하면 됨.
          </div>
          <div class="url-box" id="siteUrl">http://${ip}:${PORT}</div>
          <div id="qrcode"></div>
        </div>

        <div class="card">
          <h2>파일 업로드</h2>
          <form action="/upload" method="POST" enctype="multipart/form-data">
            <input type="file" name="files" multiple required />
            <button type="submit">파일 업로드</button>
          </form>

          <h2 style="margin-top:20px">텍스트 바로 보내기</h2>
          <form action="/text" method="POST">
            <textarea name="text" rows="4" placeholder="여기에 텍스트 쓰고 보내기" style="width:100%;background:#0f172a;color:#fff;border:1px solid #334155;border-radius:12px;padding:12px"></textarea>
            <button type="submit" style="margin-top:10px">텍스트 전송</button>
          </form>
        </div>

        <div class="card">
          <h2>전송 가능한 파일</h2>
          ${fileCards}
        </div>
      </div>

      <script>
        const siteUrl = document.getElementById('siteUrl').textContent;
        new QRCode(document.getElementById('qrcode'), {
          text: siteUrl,
          width: 180,
          height: 180,
        });

        async function deleteFile(id) {
          if (!confirm('이 파일 삭제할까?')) return;
          const res = await fetch('/delete/' + id, { method: 'DELETE' });
          if (res.ok) location.reload();
          else alert('삭제 실패');
        }
      </script>
    </body>
    </html>
  `);
});

app.post('/upload', upload.array('files'), (_req, res) => {
  res.redirect('/');
});

app.post('/text', (req, res) => {
  const text = req.body.text || '';
  if (text.trim().length === 0) return res.redirect('/');

  const name = `text-${Date.now()}.txt`;
  fs.writeFileSync(path.join(uploadDir, name), text);

  res.redirect('/');
});
});

app.get('/download/:id', (req, res) => {
  const files = listFiles();
  const file = files.find((f) => f.id === req.params.id);
  if (!file) return res.status(404).send('파일 없음');

  res.download(path.join(uploadDir, file.storedName), file.originalName);
});

app.delete('/delete/:id', (req, res) => {
  const files = listFiles();
  const file = files.find((f) => f.id === req.params.id);
  if (!file) return res.status(404).json({ ok: false, message: '파일 없음' });

  fs.unlinkSync(path.join(uploadDir, file.storedName));
  res.json({ ok: true });
});

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`서버 실행 중: http://localhost:${PORT}`);
  console.log(`같은 와이파이 폰 접속 주소: http://${getLocalIp()}:${PORT}`);
});
