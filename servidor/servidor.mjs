// Servidor do ThyroDimona (https://laudos.dradimonamacedo.com.br)
// - Arquivos estáticos do site e banco de exames (SQLite), tudo atrás de usuário e senha (HTTP Basic, HTTPS pelo Traefik).
// - Nada aqui é segredo: a senha (hash), a rubrica e o banco ficam fora do git, em pastas do servidor.
// Pastas (no contêiner): /app/site (este repositório), /app/privado (rubrica.png), /app/segredo (senha.txt),
//                        /app/dados (exames.sqlite e cópias diárias em /app/dados/copias)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const SITE = process.env.LAUDOS_SITE || '/app/site';
const PRIVADO = process.env.LAUDOS_PRIVADO || '/app/privado';
const SENHA = process.env.LAUDOS_SENHA || '/app/segredo/senha.txt';
const DADOS = process.env.LAUDOS_DADOS || '/app/dados';
const PORTA = +(process.env.LAUDOS_PORTA || 8080);
// Só para testes locais (contêiner ligado em 127.0.0.1): dispensa o login.
const SEM_LOGIN = process.env.LAUDOS_SEM_LOGIN === 'teste-local';

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8' };

/* ---------------- Banco ---------------- */
fs.mkdirSync(path.join(DADOS, 'copias'), { recursive: true });
const bd = new DatabaseSync(path.join(DADOS, 'exames.sqlite'));
bd.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS exames (
    id TEXT PRIMARY KEY,
    dados TEXT NOT NULL,          -- o exame inteiro, como a tela salva (JSON)
    paciente TEXT, tipo TEXT, data TEXT,
    salvo_em TEXT NOT NULL,       -- savedAt da tela (quem salvou por último vence)
    gravado_em TEXT NOT NULL,     -- hora do servidor
    excluido_em TEXT              -- na lixeira desde (NULL = ativo)
  );
  CREATE TABLE IF NOT EXISTS versoes (   -- toda gravação fica guardada: nada se perde
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL, acao TEXT NOT NULL, dados TEXT, salvo_em TEXT, gravado_em TEXT NOT NULL, ip TEXT
  );
  CREATE INDEX IF NOT EXISTS versoes_id ON versoes(id);
  CREATE TABLE IF NOT EXISTS preferencias (   -- frases e textos editados pela tela (Fase 6)
    chave TEXT PRIMARY KEY, valor TEXT NOT NULL, salvo_em TEXT NOT NULL, gravado_em TEXT NOT NULL
  );
`);
const q = {
  um: bd.prepare('SELECT * FROM exames WHERE id = ?'),
  ativos: bd.prepare('SELECT dados FROM exames WHERE excluido_em IS NULL'),
  tumulos: bd.prepare('SELECT id, excluido_em FROM exames WHERE excluido_em IS NOT NULL'),
  lixeira: bd.prepare('SELECT id, paciente, tipo, data, excluido_em FROM exames WHERE excluido_em IS NOT NULL ORDER BY excluido_em DESC'),
  inserir: bd.prepare('INSERT INTO exames (id, dados, paciente, tipo, data, salvo_em, gravado_em, excluido_em) VALUES (?,?,?,?,?,?,?,NULL)'),
  atualizar: bd.prepare('UPDATE exames SET dados=?, paciente=?, tipo=?, data=?, salvo_em=?, gravado_em=?, excluido_em=NULL WHERE id=?'),
  excluir: bd.prepare('UPDATE exames SET excluido_em=?, gravado_em=? WHERE id=?'),
  versao: bd.prepare('INSERT INTO versoes (id, acao, dados, salvo_em, gravado_em, ip) VALUES (?,?,?,?,?,?)'),
  pref: bd.prepare('SELECT valor, salvo_em FROM preferencias WHERE chave = ?'),
  gravarPref: bd.prepare('INSERT INTO preferencias (chave, valor, salvo_em, gravado_em) VALUES (?,?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor, salvo_em=excluded.salvo_em, gravado_em=excluded.gravado_em'),
};
const agora = () => new Date().toISOString();

function normalizar(e) {
  if (!e || typeof e !== 'object' || e.id == null || e.id === '') return null;
  const ex = { ...e, id: String(e.id) };
  if (!ex.savedAt) ex.savedAt = '1970-01-01T00:00:00.000Z';
  return ex;
}

/** Grava um exame se ele for mais novo que o do servidor. Devolve 'novo' | 'atualizado' | 'ignorado'. */
function gravarExame(e, ip, acao = 'salvar') {
  const ex = normalizar(e); if (!ex) return 'ignorado';
  const atual = q.um.get(ex.id), t = agora(), json = JSON.stringify(ex);
  if (!atual) {
    q.inserir.run(ex.id, json, ex.paciente || '', ex.tipoExame || '', ex.data || '', ex.savedAt, t);
    q.versao.run(ex.id, acao, json, ex.savedAt, t, ip);
    return 'novo';
  }
  // excluído depois desta versão, ou já existe versão mais nova: não troca, mas guarda a cópia recebida
  const velho = (atual.excluido_em && atual.excluido_em >= ex.savedAt) || (ex.savedAt <= atual.salvo_em && !atual.excluido_em);
  if (velho) {
    if (ex.savedAt !== atual.salvo_em) q.versao.run(ex.id, 'nao-aplicada', json, ex.savedAt, t, ip);
    return 'ignorado';
  }
  q.atualizar.run(json, ex.paciente || '', ex.tipoExame || '', ex.data || '', ex.savedAt, t, ex.id);
  q.versao.run(ex.id, acao, json, ex.savedAt, t, ip);
  return 'atualizado';
}

function excluirExame(id, em, ip) {
  const atual = q.um.get(String(id));
  if (!atual || atual.excluido_em) return false;
  if (em && em < atual.salvo_em) return false; // foi editado depois do pedido de exclusão: continua ativo
  const quando = em || agora();
  q.excluir.run(quando, agora(), atual.id);
  q.versao.run(atual.id, 'excluir', null, quando, agora(), ip);
  return true;
}

function estado() {
  return {
    agora: agora(),
    exames: q.ativos.all().map(r => JSON.parse(r.dados)),
    excluidos: q.tumulos.all().map(r => ({ id: r.id, em: r.excluido_em })),
  };
}

/* Cópia diária do banco (a cópia cifrada para fora do servidor é feita pelo serviço "copia") */
function copiaDiaria() {
  try {
    const dia = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bahia' });
    const destino = path.join(DADOS, 'copias', `exames-${dia}.sqlite`);
    if (fs.existsSync(destino)) return;
    bd.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
    const antigas = fs.readdirSync(path.join(DADOS, 'copias')).filter(n => /^exames-\d{4}-\d\d-\d\d\.sqlite$/.test(n)).sort();
    antigas.slice(0, Math.max(0, antigas.length - 14)).forEach(n => fs.unlinkSync(path.join(DADOS, 'copias', n)));
    console.log('copia diaria:', path.basename(destino));
  } catch (e) { console.error('copia diaria falhou:', e.message); }
}
copiaDiaria();
setInterval(copiaDiaria, 60 * 60 * 1000).unref();

/* ---------------- Login ---------------- */
let credencial = null, mtime = 0, aceitos = new Set();
function lerCredencial() {
  try {
    const st = fs.statSync(SENHA);
    if (st.mtimeMs !== mtime) {
      const [u, s, h] = fs.readFileSync(SENHA, 'utf8').trim().split(':');
      credencial = (u && s && h) ? { u, s: Buffer.from(s, 'hex'), h: Buffer.from(h, 'hex') } : null;
      mtime = st.mtimeMs; aceitos = new Set();
    }
  } catch { credencial = null; mtime = 0; aceitos = new Set(); }
  return credencial;
}
const erros = new Map();
const JANELA = 15 * 60 * 1000, LIMITE = 8;
function ipDe(req) { return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(); }
function bloqueado(i) { const e = erros.get(i); if (!e) return false; if (Date.now() - e.desde > JANELA) { erros.delete(i); return false; } return e.n >= LIMITE; }
function errou(i) { const e = erros.get(i); if (!e || Date.now() - e.desde > JANELA) erros.set(i, { n: 1, desde: Date.now() }); else e.n++; }
function autorizado(req) {
  const c = lerCredencial(), cab = req.headers.authorization || '';
  if (!c || !cab.startsWith('Basic ')) return false;
  if (aceitos.has(cab)) return true;
  const txt = Buffer.from(cab.slice(6), 'base64').toString('utf8');
  const p = txt.indexOf(':'); if (p < 0) return false;
  const h = crypto.scryptSync(txt.slice(p + 1), c.s, 64);
  const okU = crypto.timingSafeEqual(crypto.createHash('sha256').update(txt.slice(0, p)).digest(), crypto.createHash('sha256').update(c.u).digest());
  const ok = okU && crypto.timingSafeEqual(h, c.h);
  if (ok) { if (aceitos.size > 50) aceitos.clear(); aceitos.add(cab); }
  return ok;
}

/* ---------------- HTTP ---------------- */
function json(res, status, obj) {
  const corpo = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(corpo) });
  res.end(corpo);
}
function lerCorpo(req, limite = 60 * 1024 * 1024) {
  return new Promise((ok, falha) => {
    const partes = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limite) { falha(new Error('grande demais')); req.destroy(); } else partes.push(c); });
    req.on('end', () => { try { ok(n ? JSON.parse(Buffer.concat(partes).toString('utf8')) : {}); } catch (e) { falha(e); } });
    req.on('error', falha);
  });
}

async function api(req, res, url, ip) {
  const m = url.match(/^\/api\/exames(?:\/([^/]+))?(\/restaurar)?$/);
  try {
    if (url === '/api/exames' && req.method === 'GET') return json(res, 200, estado());
    if (url === '/api/sincronizar' && req.method === 'POST') {
      const corpo = await lerCorpo(req);
      const r = { novos: 0, atualizados: 0, excluidos: 0 };
      bd.exec('BEGIN');
      try {
        for (const e of (Array.isArray(corpo.exames) ? corpo.exames : [])) {
          const x = gravarExame(e, ip, corpo.origem === 'importacao' ? 'importar' : 'salvar');
          if (x === 'novo') r.novos++; else if (x === 'atualizado') r.atualizados++;
        }
        for (const d of (Array.isArray(corpo.excluir) ? corpo.excluir : [])) if (excluirExame(d.id, d.em, ip)) r.excluidos++;
        bd.exec('COMMIT');
      } catch (e) { bd.exec('ROLLBACK'); throw e; }
      return json(res, 200, { ...estado(), resultado: r });
    }
    const pm = url.match(/^\/api\/preferencias\/([a-z0-9_-]{1,40})$/);
    if (pm && req.method === 'GET') {
      const r = q.pref.get(pm[1]);
      return json(res, 200, r ? { valor: JSON.parse(r.valor), salvoEm: r.salvo_em } : { valor: null, salvoEm: null });
    }
    if (pm && req.method === 'PUT') {
      const corpo = await lerCorpo(req, 2 * 1024 * 1024);
      if (!corpo || typeof corpo.valor !== 'object' || corpo.valor === null) return json(res, 400, { erro: 'valor inválido' });
      const json1 = JSON.stringify(corpo.valor), quando = String(corpo.salvoEm || agora()), t = agora();
      q.gravarPref.run(pm[1], json1, quando, t);
      q.versao.run('preferencia:' + pm[1], 'salvar', json1, quando, t, ip); // histórico: dá para voltar atrás
      return json(res, 200, { ok: true, salvoEm: quando });
    }
    if (url === '/api/lixeira' && req.method === 'GET') return json(res, 200, { itens: q.lixeira.all() });
    if (m && m[1] && m[2] && req.method === 'POST') {
      const atual = q.um.get(decodeURIComponent(m[1]));
      if (!atual || !atual.excluido_em) return json(res, 404, { erro: 'não está na lixeira' });
      const ex = { ...JSON.parse(atual.dados), savedAt: agora() };
      gravarExame(ex, ip, 'restaurar');
      return json(res, 200, { exame: ex });
    }
    if (m && m[1] && !m[2] && req.method === 'PUT') {
      const ex = await lerCorpo(req, 10 * 1024 * 1024);
      if (String(ex.id) !== decodeURIComponent(m[1])) return json(res, 400, { erro: 'id diferente' });
      const x = gravarExame(ex, ip);
      const atual = q.um.get(String(ex.id));
      return json(res, 200, { resultado: x, exame: atual && !atual.excluido_em ? JSON.parse(atual.dados) : null, excluido: !!(atual && atual.excluido_em) });
    }
    if (m && m[1] && !m[2] && req.method === 'DELETE') {
      const em = new URL(req.url, 'http://x').searchParams.get('em');
      return json(res, 200, { excluido: excluirExame(decodeURIComponent(m[1]), em, ip) });
    }
    return json(res, 404, { erro: 'não encontrado' });
  } catch (e) {
    console.error('api:', e.message);
    return json(res, 500, { erro: 'falha no servidor' });
  }
}

http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  const ip = ipDe(req);
  if (!SEM_LOGIN) {
    if (bloqueado(ip)) { res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '900' }); return res.end('Muitas tentativas. Tente de novo em 15 minutos.'); }
    if (!lerCredencial()) { res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Senha ainda não definida no servidor.'); }
    if (!autorizado(req)) {
      if (req.headers.authorization) errou(ip);
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="ThyroDimona - Dra. Dimona Macedo", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end('Acesso restrito.');
    }
    erros.delete(ip);
  }
  let url; try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  if (url.startsWith('/api/')) return api(req, res, url, ip);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  let arquivo;
  if (url === '/rubrica.png') arquivo = path.join(PRIVADO, 'rubrica.png');
  else {
    if (url.split('/').some(seg => seg.startsWith('.')) || url.startsWith('/servidor/')) { res.writeHead(404); return res.end(); }
    arquivo = path.join(SITE, url === '/' ? 'index.html' : url);
    if (!arquivo.startsWith(SITE + '/')) { res.writeHead(404); return res.end(); }
  }
  fs.stat(arquivo, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado.'); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size, 'Cache-Control': 'private, no-cache', 'Last-Modified': st.mtime.toUTCString() });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(arquivo).pipe(res);
  });
}).listen(PORTA, () => console.log('laudos: ouvindo na', PORTA, SEM_LOGIN ? '(SEM LOGIN: teste local)' : ''));
