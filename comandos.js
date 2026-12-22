import { downloadMediaMessage } from 'baileys'
import sharp from 'sharp'
import { randomInt } from 'node:crypto'

const ao = l => l[randomInt(l.length)]
const json = async url => (await fetch(url, { signal: AbortSignal.timeout(10000) })).json()
const ultimo = new Map()
let lembretes = 0

function calc(expr) { // calculadora sem eval
  const t = expr.replace(/,/g, '.').match(/\d+(\.\d+)?|\S/g) || []
  let i = 0
  const fator = () => {
    const x = t[i++]
    if (x === '-') return -fator()
    if (x === '(') { const v = soma(); if (t[i++] !== ')') return NaN; return v }
    return Number(x)
  }
  const prod = () => { let v = fator(); while (t[i] === '*' || t[i] === '/') v = t[i++] === '*' ? v * fator() : v / fator(); return v }
  const soma = () => { let v = prod(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + prod() : v - prod(); return v }
  const r = soma()
  return i === t.length ? r : NaN
}

export const menu = `⚡ *CYBER-FORCE BOT* ⚡

*Ferramentas*
!calc 5*(2+3)
!clima Luanda
!cambio 100 USD AOA
!senha 16
!imc 70 1.75
!idade 25/04/2000
!base64 texto
!decodificar dGV4dG8=
!binario texto
!inverter texto
!contar texto

*Organização*
!lembrar 10 beber água (minutos)
!nota texto | !notas | !limparnotas
!enquete Pergunta? | Sim | Não

*Diversão*
!dado !moeda !ppt pedra !8bola pergunta
!escolher a, b, c
!numero 1 100

*Imagem*
!figurinha (envie numa foto com esta legenda)
!perfil

!ping !hora !menu`

export async function comandos(sock, user, m, texto) {
  if (!texto.startsWith('!')) return false
  const id = m.key.remoteJid, autor = m.key.participant || id
  const [cmd, ...p] = texto.split(/\s+/), c = cmd.toLowerCase(), resto = p.join(' ')
  const r = async t => { await sock.sendMessage(id, { text: String(t) }, { quoted: m }); return true }
  if (!menu.includes(c)) return false // os comandos de grupo são tratados em grupos.js
  const chave = user.id + autor
  if (Date.now() - (ultimo.get(chave) || 0) < 2000) return true // evita spam
  ultimo.set(chave, Date.now())
  const notas = ((user.notas ||= {})[id] ||= [])
  try {
    switch (c) {
      case '!menu': return r(menu)
      case '!ping': return r('🏓 Bot online!')
      case '!hora': return r(new Date().toLocaleString('pt', { timeZone: 'Africa/Luanda' }))
      case '!dado': return r(`🎲 Saiu ${randomInt(1, 7)}`)
      case '!moeda': return r(ao(['🪙 Cara', '🪙 Coroa']))
      case '!8bola': return r(ao(['🎱 Sim!', '🎱 Não.', '🎱 Talvez.', '🎱 Com certeza!', '🎱 Pergunta mais tarde.']))
      case '!escolher': return r('👉 ' + ao(resto.split(',')).trim())
      case '!numero': { const a = parseInt(p[0]), b = parseInt(p[1]); return r(b > a ? `🔢 ${randomInt(a, b + 1)}` : 'Exemplo: !numero 1 100') }
      case '!ppt': {
        const op = ['pedra', 'papel', 'tesoura'], eu = op.indexOf(p[0]?.toLowerCase()), bot = randomInt(3)
        return r(eu < 0 ? 'Exemplo: !ppt pedra' : `Eu: ${op[bot]}. ${['Empate!', 'Ganhaste! 🎉', 'Ganhei! 😎'][(eu - bot + 3) % 3]}`)
      }
      case '!calc': { const v = calc(resto.slice(0, 200)); return r(Number.isFinite(v) ? `🧮 ${v}` : 'Exemplo: !calc 5*(2+3)') }
      case '!senha': {
        const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#$%&*'
        return r(Array.from({ length: Math.min(Math.max(parseInt(p[0]) || 16, 8), 64) }, () => ao(abc)).join(''))
      }
      case '!imc': { const [kg, h] = p.map(x => parseFloat(x.replace(',', '.'))); return r(kg > 0 && h > 0 ? `IMC: ${(kg / h ** 2).toFixed(1)}` : 'Exemplo: !imc 70 1.75') }
      case '!idade': {
        const [d, me, a] = resto.split('/').map(Number), h = new Date()
        const n = h.getFullYear() - a - (h.getMonth() + 1 < me || (h.getMonth() + 1 === me && h.getDate() < d) ? 1 : 0)
        return r(n >= 0 && n < 130 ? `🎂 ${n} anos` : 'Exemplo: !idade 25/04/2000')
      }
      case '!base64': return r(Buffer.from(resto).toString('base64') || 'Escreva um texto.')
      case '!decodificar': return r(Buffer.from(resto, 'base64').toString() || 'Escreva o código.')
      case '!binario': return r([...Buffer.from(resto.slice(0, 200))].map(b => b.toString(2).padStart(8, '0')).join(' ') || 'Escreva um texto.')
      case '!inverter': return r([...resto].reverse().join('') || 'Escreva um texto.')
      case '!contar': return r(`${p.length} palavras, ${resto.length} caracteres`)
      case '!nota': if (!resto || notas.length >= 20) return r('Escreva a nota (máximo 20).'); notas.push(resto.slice(0, 300)); return r('📝 Nota guardada.')
      case '!notas': return r(notas.map((n, i) => `${i + 1}. ${n}`).join('\n') || 'Sem notas.')
      case '!limparnotas': notas.length = 0; return r('Notas apagadas.')
      case '!lembrar': {
        const min = Number(p[0]), aviso = p.slice(1).join(' ')
        if (!(min > 0 && min <= 1440) || !aviso || lembretes >= 200) return r('Exemplo: !lembrar 10 beber água (até 1440 minutos)')
        lembretes++
        setTimeout(() => { lembretes--; r('⏰ Lembrete: ' + aviso).catch(console.error) }, min * 60000)
        return r(`Certo, aviso daqui a ${min} min.`)
      }
      case '!enquete': {
        const [name, ...values] = resto.split('|').map(x => x.trim()).filter(Boolean)
        if (values.length < 2 || values.length > 12) return r('Exemplo: !enquete Vamos? | Sim | Não')
        await sock.sendMessage(id, { poll: { name, values, selectableCount: 1 } }); return true
      }
      case '!clima': {
        const g = (await json(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=${encodeURIComponent(resto)}`)).results?.[0]
        if (!g) return r('Cidade não encontrada. Exemplo: !clima Luanda')
        const w = (await json(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`)).current
        return r(`🌤️ *${g.name}*\n${w.temperature_2m} °C\nHumidade ${w.relative_humidity_2m}%\nVento ${w.wind_speed_10m} km/h`)
      }
      case '!cambio': {
        const v = Number(p[0]), de = p[1]?.toUpperCase(), para = p[2]?.toUpperCase()
        if (!(v > 0) || !/^[A-Z]{3}$/.test(de) || !para) return r('Exemplo: !cambio 100 USD AOA')
        const taxa = (await json(`https://open.er-api.com/v6/latest/${de}`)).rates?.[para]
        return r(taxa ? `💱 ${v} ${de} = ${(v * taxa).toFixed(2)} ${para}` : 'Moeda não encontrada.')
      }
      case '!perfil': {
        const url = await sock.profilePictureUrl(m.key.participantAlt || autor, 'image').catch(() => null)
        if (!url) return r('Não consegui ver a foto de perfil.')
        await sock.sendMessage(id, { image: { url } }, { quoted: m }); return true
      }
      case '!figurinha': {
        const img = m.message?.imageMessage
        if (!img || Number(img.fileLength) > 5e6) return r('Envie uma foto (até 5 MB) com a legenda !figurinha')
        const dados = await downloadMediaMessage(m, 'buffer', {})
        const sticker = await sharp(dados).resize(512, 512, { fit: 'contain', background: '#0000' }).webp().toBuffer()
        await sock.sendMessage(id, { sticker }); return true
      }
      default: return false
    }
  } catch (e) { console.error(e); return r('Não consegui fazer isso agora. Tente de novo.') }
}
