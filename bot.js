import makeWASocket, { useMultiFileAuthState, fetchLatestBaileysVersion, DisconnectReason } from 'baileys'
import { entradas, mensagemGrupo } from './grupos.js'
import { comandos } from './comandos.js'
import QRCode from 'qrcode'
import pino from 'pino'
import { rm } from 'node:fs/promises'

const bots = new Map() // id do cliente -> { sock, qr, estado }
export const estado = id => { const b = bots.get(id); return { estado: b?.estado || 'desligado', qr: b?.qr || null } }
// acesso gratuito por agora: mude GRATIS para false para voltar a cobrar
export const GRATIS = true
export const ativo = u => !u.bloqueado && (GRATIS || u.ate > Date.now())
const pasta = id => `dados/sessoes/${id}`

export async function ligar(user) {
  if (bots.has(user.id)) return
  const bot = { estado: 'a ligar', qr: null }
  bots.set(user.id, bot)
  try {
    const { state, saveCreds } = await useMultiFileAuthState(pasta(user.id))
    const { version } = await fetchLatestBaileysVersion()
    if (bots.get(user.id) !== bot) return
    const sock = bot.sock = makeWASocket({ version, auth: state, logger: pino({ level: 'silent' }) })
    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
      if (bots.get(user.id) !== bot) return
      if (qr) { bot.qr = await QRCode.toDataURL(qr); bot.estado = 'aguarda QR' }
      if (connection === 'open') { bot.qr = null; bot.estado = 'ligado' }
      if (connection === 'close') {
        bots.delete(user.id)
        const codigo = lastDisconnect?.error?.output?.statusCode
        if (codigo === DisconnectReason.loggedOut) await rm(pasta(user.id), { recursive: true, force: true })
        else if (ativo(user) && (state.creds.registered || state.creds.me || codigo === DisconnectReason.restartRequired))
          setTimeout(() => ligar(user), 5000)
      }
    })
    sock.ev.on('group-participants.update', e => { if (ativo(user)) entradas(sock, user, e).catch(console.error) })
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify' || !ativo(user)) return
      for (const m of messages) {
        const de = m.key.remoteJid || ''
        if (de.endsWith('@g.us')) {
          const t = (m.message?.conversation || m.message?.extendedTextMessage?.text || m.message?.imageMessage?.caption || '').trim()
          if (t) await mensagemGrupo(sock, user, m, t).catch(console.error)
          continue
        }
        // ignora mensagens próprias, estados e canais
        if (m.key.fromMe || !/@(s\.whatsapp\.net|lid)$/.test(de)) continue
        const texto = (m.message?.conversation || m.message?.extendedTextMessage?.text || m.message?.imageMessage?.caption || '').trim()
        if (!texto) continue
        if (await comandos(sock, user, m, texto).catch(console.error)) continue
        const opcao = user.opcoes[Number(texto) - 1]
        const resposta = opcao ? opcao.resposta
          : [user.saudacao, ...user.opcoes.map((o, i) => `${i + 1}. ${o.titulo}`)].join('\n')
        await sock.sendMessage(de, { text: resposta }).catch(console.error)
      }
    })
  } catch (e) { console.error(e); bots.delete(user.id) }
}

export async function desligar(id) {
  const b = bots.get(id)
  bots.delete(id)
  await b?.sock?.logout().catch(() => {})
  await rm(pasta(id), { recursive: true, force: true })
}
