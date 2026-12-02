const http = require('http');
const fs = require('fs');
const path = require('path');

const publicFiles = new Map([
  ['/index.html', 'index.html'],
  ['/login.html', 'login.html'],
  ['/criar_conta.html', 'criar_conta.html'],
  ['/script.js', 'script.js'],
  ['/style.css', 'style.css'],
  ['/supabaseClient.js', 'supabaseClient.js'],
  ['/favicon.ico', 'favicon.ico'],
]);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
};

function createServer() {
  return http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Metodo nao permitido');
      return;
    }

    let pathname;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Requisicao invalida');
      return;
    }

    if (pathname === '/') pathname = '/login.html';
    const fileName = publicFiles.get(pathname);
    if (!fileName) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Arquivo nao encontrado');
      return;
    }

    const filePath = path.join(__dirname, fileName);
    fs.readFile(filePath, (error, data) => {
      if (error) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Arquivo nao encontrado');
        return;
      }

      res.writeHead(200, {
        'Content-Type': contentTypes[path.extname(filePath)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  });
}

if (require.main === module) {
  const PORT = process.env.PORT || 4000;
  createServer().listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
  });
}

module.exports = { createServer };
