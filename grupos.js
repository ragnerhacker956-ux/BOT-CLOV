import { comandos, menu } from './comandos.js'
const padrao = { despedida: '', palavras: '', ligado: false, antilink: false, boasVindas: 'Bem-vindo(a) {nome} ao grupo {grupo}! 🎉', regras: 'Respeito entre todos. Sem spam.' }
export const config = user => ({ ...padrao, ...user.grupo })
const tag = id => '@' + id.split('@')[0]
const meta = (sock, id) => sock.groupMetadata(id)
// um participante pode aparecer pelo número ou pelo identificador oculto (lid)
const eAdmin = (g, ...ids) => g.participants.some(p => p.admin && [p.id, p.phoneNumber, p.lid].some(x => x && ids.includes(x)))

export async function entradas(sock, user, { id, participants, action }) {
  const c = config(user)
  const modelo = action === 'add' ? c.boasVindas : action === 'remove' ? c.despedida : ''
  if (!c.ligado || !modelo) return
  const g = await meta(sock, id)
  for (const p of participants) {
    const text = modelo.replaceAll('{nome}', tag(p.id)).replaceAll('{grupo}', g.subject)
    // a foto pode estar escondida pela privacidade: nesse caso vai o logótipo
    const foto = await sock.profilePictureUrl(p.phoneNumber || p.id, 'image').catch(() => null)
    await sock.sendMessage(id, { image: { url: foto || 'public/logo.jpg' }, caption: text, mentions: [p.id] })
  }
}

const ajuda = `*Grupo*
!regras !ranking
*Só administradores*
!todos aviso
!fechar | !abrir
!remover / !promover / !rebaixar @pessoa
!advertir @pessoa (3 = remove) | !perdoar @pessoa
!apagar (responda a uma mensagem)
!link !info !sorteio`

export async function mensagemGrupo(sock, user, m, texto) {
  const c = config(user)
  if (!c.ligado) return
  const id = m.key.remoteJid
  const [cmd, ...resto] = texto.split(/\s+/)
  const comando = cmd.toLowerCase()
  const responder = (text, extra) => sock.sendMessage(id, { text, ...extra })
  const autor = m.key.participant
  const pontos = ((user.pontos ||= {})[id] ||= {})
  pontos[autor] = (pontos[autor] || 0) + 1
  if (comando === '!menu') return responder(menu + '\n\n' + ajuda)
  if (comando === '!ranking') {
    const top = Object.entries(pontos).sort((a, b) => b[1] - a[1]).slice(0, 10)
    return responder('🏆 *Mais ativos*\n' + top.map(([p, n], i) => `${i + 1}. ${tag(p)}: ${n}`).join('\n'), { mentions: top.map(t => t[0]) })
  }
  if (comando === '!regras') return responder(c.regras)
  const proibida = c.palavras.split(',').map(p => p.trim().toLowerCase()).filter(Boolean).some(p => texto.toLowerCase().includes(p))
  const temLink = proibida || c.antilink && /(https?:\/\/|www\.|chat\.whatsapp\.com|wa\.me\/)/i.test(texto)
  if (!temLink && await comandos(sock, user, m, texto)) return
  if (!temLink && !['!advertir', '!perdoar', '!apagar', '!todos', '!fechar', '!abrir', '!remover', '!promover', '!rebaixar', '!link', '!info', '!sorteio'].includes(comando)) return

  const g = await meta(sock, id)
  const admin = m.key.fromMe || eAdmin(g, m.key.participant, m.key.participantAlt)
  if (temLink) {
    if (!admin) await sock.sendMessage(id, { delete: m.key }) // o número do bot tem de ser admin
    return
  }
  if (!admin) return responder('Este comando é só para administradores.')
  if (comando === '!todos') {
    const ids = g.participants.map(p => p.id)
    return responder(`${resto.join(' ') || 'Atenção, pessoal!'}\n\n${ids.map(tag).join(' ')}`, { mentions: ids })
  }
  if (comando === '!fechar') return sock.groupSettingUpdate(id, 'announcement')
  if (comando === '!abrir') return sock.groupSettingUpdate(id, 'not_announcement')
  if (comando === '!link') return responder('https://chat.whatsapp.com/' + await sock.groupInviteCode(id))
  if (comando === '!info') return responder(`*${g.subject}*\nMembros: ${g.participants.length}\nAdmins: ${g.participants.filter(p => p.admin).length}`)
  if (comando === '!sorteio') {
    const p = g.participants[Math.floor(Math.random() * g.participants.length)].id
    return responder(`🎉 O sorteado foi ${tag(p)}`, { mentions: [p] })
  }
  const ctx = m.message?.extendedTextMessage?.contextInfo
  if (comando === '!apagar') {
    if (ctx?.stanzaId) await sock.sendMessage(id, { delete: { remoteJid: id, id: ctx.stanzaId, participant: ctx.participant, fromMe: false } })
    return
  }
  if (comando === '!advertir' || comando === '!perdoar') {
    const p = ctx?.mentionedJid?.[0]
    if (!p) return responder('Mencione a pessoa. Exemplo: !advertir @pessoa')
    const avisos = ((user.avisos ||= {})[id] ||= {})
    avisos[p] = comando === '!perdoar' ? 0 : (avisos[p] || 0) + 1
    await responder(`⚠️ ${tag(p)}: ${avisos[p]}/3 advertências`, { mentions: [p] })
    if (avisos[p] >= 3) { avisos[p] = 0; await sock.groupParticipantsUpdate(id, [p], 'remove') }
    return
  }
  const acao = { '!remover': 'remove', '!promover': 'promote', '!rebaixar': 'demote' }[comando]
  const alvos = m.message?.extendedTextMessage?.contextInfo?.mentionedJid || []
  if (alvos.length) await sock.groupParticipantsUpdate(id, alvos, acao)
}
