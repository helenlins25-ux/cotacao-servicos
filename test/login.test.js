import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORTA = 4390 + Math.floor(Math.random() * 100);
const BASE = `http://localhost:${PORTA}`;
const SENHA = 'senha-de-teste-9731';
let proc, dir, saida = '';

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'login-'));
  proc = spawn(process.execPath, ['--experimental-sqlite', 'src/server.js'], {
    env: { ...process.env, DB_ENGINE: 'sqlite', DATABASE_URL: '', MAIL_MODE: 'mock', ADMIN_EMAIL: 'adm@teste.com', ADMIN_SENHA: SENHA, DATA_DIR: dir, PORT: String(PORTA) },
  });
  proc.stdout.on('data', (d) => { saida += d; });
  proc.stderr.on('data', (d) => { saida += d; });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`${BASE}/login`); return; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  throw new Error('Servidor não subiu: ' + saida);
});
after(() => { proc?.kill(); rmSync(dir, { recursive: true, force: true }); });

const postar = (rota, dados) => fetch(BASE + rota, {
  method: 'POST', redirect: 'manual',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
  body: new URLSearchParams(dados).toString(),
});

test('GET /login mostra a nova tela', async () => {
  const r = await fetch(`${BASE}/login`);
  const t = await r.text();
  assert.equal(r.status, 200);
  assert.match(t, /Acesse sua conta/);
  assert.match(t, /Gestão de fretes com precisão e controle/);
});

test('senha errada: 401 em JSON, sem cookie de sessão', async () => {
  const r = await postar('/login', { email: 'adm@teste.com', senha: 'errada' });
  assert.equal(r.status, 401);
  assert.equal((await r.json()).erro, 'E-mail ou senha incorretos.');
  assert.equal(r.headers.get('set-cookie'), null);
});

test('login correto: 200, cookie de sessão e redireciona para a página inicial', async () => {
  const r = await postar('/login', { email: 'adm@teste.com', senha: SENHA });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, redirect: '/' });
  assert.match(r.headers.get('set-cookie') || '', /sid=/);
});

test('sem JavaScript o formulário continua funcionando (redirecionamentos)', async () => {
  const ruim = await fetch(`${BASE}/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'email=adm@teste.com&senha=x' });
  assert.equal(ruim.status, 302);
  assert.match(ruim.headers.get('location'), /\/login\?erro=1/);
  const bom = await fetch(`${BASE}/login`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `email=adm@teste.com&senha=${SENHA}` });
  assert.equal(bom.status, 302);
  assert.equal(bom.headers.get('location'), '/');
});

test('recuperação de senha responde igual para e-mail existente e inexistente', async () => {
  const a = await postar('/esqueci-senha', { email: 'adm@teste.com' });
  const b = await postar('/esqueci-senha', { email: 'ninguem@teste.com' });
  assert.equal(a.status, 200);
  assert.deepEqual(await a.json(), await b.json());
});

test('a senha não aparece nos logs do servidor', async () => {
  assert.equal(saida.includes(SENHA), false);
});
