const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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

// HTML sempre revalida (deploy novo aparece na hora, resposta 304 e leve);
// JS/CSS podem ficar 1 min no navegador; favicon, 1 dia.
const cacheControlPorExtensao = {
  '.html': 'no-cache',
  '.js': 'public, max-age=60, stale-while-revalidate=3600',
  '.css': 'public, max-age=60, stale-while-revalidate=3600',
  '.ico': 'public, max-age=86400',
};

// Arquivos publicos sao poucos e pequenos (~100 KB no total) e so mudam
// em deploy (processo novo): ficam em memoria, sem ler o disco a cada
// requisicao. O ETag permite responder 304 sem reenviar o arquivo.
const arquivosEmMemoria = new Map();
for (const fileName of new Set(publicFiles.values())) {
  try {
    const data = fs.readFileSync(path.join(__dirname, fileName));
    const etag = '"' + crypto.createHash('sha256').update(data).digest('hex').slice(0, 16) + '"';
    arquivosEmMemoria.set(fileName, { data, etag });
  } catch {
    // Arquivo ausente: a rota responde 404, como antes.
  }
}

function etagConfere(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  return ifNoneMatch.split(',').some((valor) => {
    const limpo = valor.trim().replace(/^W\//, '');
    return limpo === etag || limpo === '*';
  });
}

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

    // Health check leve (Render): nao le arquivo nem toca no Supabase.
    if (pathname === '/healthz') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': 2,
      });
      res.end(req.method === 'HEAD' ? undefined : 'ok');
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

    const arquivo = arquivosEmMemoria.get(fileName);
    if (!arquivo) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Arquivo nao encontrado');
      return;
    }

    const extensao = path.extname(fileName);
    const headers = {
      'Content-Type': contentTypes[extensao] || 'application/octet-stream',
      'Cache-Control': cacheControlPorExtensao[extensao] || 'no-cache',
      ETag: arquivo.etag,
    };

    if (etagConfere(req.headers['if-none-match'], arquivo.etag)) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    headers['Content-Length'] = arquivo.data.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : arquivo.data);
  });
}

if (require.main === module) {
  const PORT = process.env.PORT || 4000;
  createServer().listen(PORT, () => {
    console.log(`Servidor rodando na porta ${PORT}`);
  });
}

module.exports = { createServer };
