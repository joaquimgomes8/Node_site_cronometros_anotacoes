const http = require('http');
const fs = require('fs');
const path = require('path');

// Carrega variáveis de um arquivo .env local (sem instalar nada novo).
// Em produção (Render), as variáveis já vêm do ambiente e o .env nem existe.
function loadEnv() {
  try {
    const lines = fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim();
      if (key && !(key in process.env)) process.env[key] = value;
    }
  } catch {
    // Sem .env — normal em produção, onde as variáveis vêm do ambiente.
  }
}
loadEnv();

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

    // Configuração do Supabase servida em tempo de execução.
    // A chave chega ao navegador (ela é pública por desenho),
    // mas nunca mais fica gravada no repositório.
    if (pathname === '/supabase-config.js') {
      const url = process.env.SUPABASE_URL || '';
      const anonKey = process.env.SUPABASE_ANON_KEY || '';
      if (!url || !anonKey) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Configuracao do Supabase ausente no servidor');
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end('window.__SUPABASE_CONFIG__ = ' + JSON.stringify({ url, anonKey }) + ';');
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
