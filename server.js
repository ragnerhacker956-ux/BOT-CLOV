import express from 'express'
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { config } from './grupos.js'
import { ligar, desligar, estado, ativo, GRATIS } from './bot.js'

const ADMIN = process.env.ADMIN_KEY
// a chave é opcional: sem ela, o painel de administrador fica desativado
if (ADMIN && ADMIN.length < 12) { console.error('ADMIN_KEY precisa de 12 ou mais caracteres'); process.exit(1) }
mkdirSync('dados/sessoes', { recursive: true })
const FICH = 'dados/users.json'
const users = existsSync(FICH) ? JSON.parse(readFileSync(FICH)) : []
const guardar = () => writeFileSync(FICH, JSON.stringify(users, null, 2))
const sessoes = new Map()
const hash = (senha, sal) => scryptSync(senha, sal, 64)
const igual = (a, b) => a.length === b.length && timingSafeEqual(a, b)

const app = express()
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1)
app.get('/api/config', (req, res) => res.json({ admin: !!ADMIN }))
app.use(express.json({ limit: '20kb' }), express.static('public'))

const tentativas = new Map()
const limite = (req, res, next) => {
  const agora = Date.now()
  const lista = (tentativas.get(req.ip) || []).filter(t => agora - t < 600000)
  if (lista.length >= 20) return res.status(429).json({ erro: 'Muitas tentativas. Aguarde 10 minutos.' })
  tentativas.set(req.ip, [...lista, agora]); next()
}
const entrar = (res, u) => {
  const t = randomBytes(32).toString('hex')
  sessoes.set(t, u.id)
  res.cookie('s', t, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production' })
  res.json({ ok: true })
}
app.post('/api/registar', limite, (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase(), senha = String(req.body.senha || '')
  if (!email.includes('@') || senha.length < 8) return res.status(400).json({ erro: 'Email válido e senha com 8+ caracteres.' })
  if (users.some(u => u.email === email)) return res.status(400).json({ erro: 'Este email já está registado.' })
  const sal = randomBytes(16).toString('hex')
  const u = { id: randomUUID(), email, sal, senha: hash(senha, sal).toString('hex'), ate: 0,
    saudacao: 'Olá! Escolha uma opção:', opcoes: [{ titulo: 'Horário', resposta: 'Atendemos das 8h às 17h.' }] }
  users.push(u); guardar(); entrar(res, u)
})
app.post('/api/entrar', limite, (req, res) => {
  const u = users.find(u => u.email === String(req.body.email || '').trim().toLowerCase())
  if (!u || !igual(hash(String(req.body.senha || ''), u.sal), Buffer.from(u.senha, 'hex')))
    return res.status(401).json({ erro: 'Email ou senha errados.' })
  entrar(res, u)
})

const auth = (req, res, next) => {
  const t = /(?:^|; )s=([a-f0-9]+)/.exec(req.headers.cookie || '')?.[1]
  req.user = users.find(u => u.id === sessoes.get(t))
  req.user ? next() : res.status(401).json({ erro: 'Entre na sua conta.' })
}
app.get('/api/eu', auth, (req, res) => {
  const u = req.user
  res.json({ email: u.email, ate: u.ate, ativo: ativo(u), gratis: GRATIS, saudacao: u.saudacao, opcoes: u.opcoes, grupo: config(u), ...estado(u.id) })
})
app.post('/api/menu', auth, (req, res) => {
  const { saudacao, opcoes } = req.body
  if (typeof saudacao !== 'string' || !Array.isArray(opcoes) || opcoes.length > 10) return res.status(400).json({ erro: 'Menu inválido (máximo 10 opções).' })
  req.user.saudacao = saudacao.slice(0, 500)
  req.user.opcoes = opcoes.map(o => ({ titulo: String(o.titulo).slice(0, 60), resposta: String(o.resposta).slice(0, 1000) }))
  guardar(); res.json({ ok: true })
})
app.post('/api/grupo', auth, (req, res) => {
  const { ligado, antilink, boasVindas, regras, despedida, palavras } = req.body
  req.user.grupo = { ligado: !!ligado, antilink: !!antilink, boasVindas: String(boasVindas).slice(0, 1000), regras: String(regras).slice(0, 2000), despedida: String(despedida || '').slice(0, 1000), palavras: String(palavras || '').slice(0, 1000) }
  guardar(); res.json({ ok: true })
})
app.post('/api/ligar', auth, (req, res) => {
  if (!ativo(req.user)) return res.status(403).json({ erro: 'A sua assinatura não está ativa.' })
  ligar(req.user); res.json({ ok: true })
})
app.post('/api/desligar', auth, async (req, res) => { await desligar(req.user.id); res.json({ ok: true }) })

const admin = (req, res, next) =>
  ADMIN && igual(Buffer.from(req.headers['x-admin'] || ''), Buffer.from(ADMIN)) ? next() : res.status(401).json({ erro: 'Chave errada.' })
app.get('/api/admin', limite, admin, (req, res) => res.json(users.map(u => ({ id: u.id, email: u.email, ate: u.ate, bloqueado: !!u.bloqueado }))))
app.post('/api/admin/:id', admin, (req, res) => {
  const u = users.find(u => u.id === req.params.id)
  if (!u) return res.status(404).json({ erro: 'Cliente não encontrado.' })
  u.ate = req.body.dias > 0 ? Math.max(u.ate, Date.now()) + req.body.dias * 86400000 : 0
  u.bloqueado = !(req.body.dias > 0)
  if (u.bloqueado) desligar(u.id)
  guardar(); res.json({ ok: true })
})

setInterval(guardar, 30000) // grava notas, pontos e advertências
users.filter(u => ativo(u) && existsSync(`dados/sessoes/${u.id}/creds.json`)).forEach(ligar)
app.listen(process.env.SERVER_PORT || process.env.PORT || 3000, () => console.log('Aberto em http://localhost:' + (process.env.SERVER_PORT || process.env.PORT || 3000)))
