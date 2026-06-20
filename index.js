import TelegramBot from 'node-telegram-bot-api'
import QRCode from 'qrcode'

const TOKEN = '8976835528:AAGY653vQwT4DaDsQq2QoTeAVa2WpfmS_kA'
const bot = new TelegramBot(TOKEN, { polling: true })

// ============================================================
//  PIX — edite com sua chave
// ============================================================
const PIX = {
  chave: '079204c1-dca4-49ae-b9a7-ce9d014fc632',       // sua chave aleatória
  nome: 'gustavo henrique',              // nome do recebedor
  cidade: 'rio de janeiro',                // sua cidade (sem acento)
}

// ============================================================
//  PRODUTOS — edite com seus preços e serviços
// ============================================================
const produtos = [
  { id: 1, nome: 'Bot WhatsApp Básico',  preco: 97,  descricao: 'Menu automático + respostas prontas' },
  { id: 2, nome: 'Bot WhatsApp Pro',     preco: 197, descricao: 'Básico + agendamento + lembretes' },
  { id: 3, nome: 'Bot Telegram Básico',  preco: 87,  descricao: 'Menu + tabela de preços + carrinho' },
  { id: 4, nome: 'Bot Telegram Pro',     preco: 177, descricao: 'Básico + pagamento + notificações' },
  { id: 5, nome: 'Pacote Completo',      preco: 347, descricao: 'WhatsApp + Telegram + 1 mês suporte' },
]

// ============================================================
//  CARRINHO
// ============================================================
const carrinhos = {}

function getCarrinho(userId) {
  if (!carrinhos[userId]) carrinhos[userId] = []
  return carrinhos[userId]
}

function totalCarrinho(userId) {
  return getCarrinho(userId).reduce((acc, item) => acc + item.preco * item.qty, 0)
}

// ============================================================
//  GERAR PAYLOAD PIX (padrão Banco Central)
// ============================================================
function gerarPixPayload(chave, nome, cidade, valor) {
  function campo(id, valor) {
    const len = valor.length.toString().padStart(2, '0')
    return `${id}${len}${valor}`
  }

  function crc16(str) {
    let crc = 0xFFFF
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8
      for (let j = 0; j < 8; j++) {
        crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1
      }
    }
    return (crc & 0xFFFF).toString(16).toUpperCase().padStart(4, '0')
  }

  const pixKey = campo('00', 'BR.GOV.BCB.PIX') + campo('01', chave)
  const merchantInfo = campo('26', pixKey)
  const nomeFormatado = nome.substring(0, 25).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const cidadeFormatada = cidade.substring(0, 15).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const valorStr = valor.toFixed(2)

  const payload =
    campo('00', '01') +
    merchantInfo +
    campo('52', '0000') +
    campo('53', '986') +
    campo('54', valorStr) +
    campo('58', 'BR') +
    campo('59', nomeFormatado) +
    campo('60', cidadeFormatada) +
    campo('62', campo('05', '***')) +
    '6304'

  return payload + crc16(payload)
}

// ============================================================
//  TECLADOS
// ============================================================
const tecladoInicio = {
  reply_markup: {
    keyboard: [
      ['📋 Ver Produtos', '🛒 Meu Carrinho'],
      ['✅ Finalizar Pedido', '❌ Limpar Carrinho'],
    ],
    resize_keyboard: true,
  },
}

function tecladoProdutos() {
  const botoes = produtos.map(p => ([{
    text: `➕ ${p.nome} — R$${p.preco}`,
    callback_data: `add_${p.id}`,
  }]))
  botoes.push([{ text: '🛒 Ver Carrinho', callback_data: 'ver_carrinho' }])
  return { reply_markup: { inline_keyboard: botoes } }
}

// ============================================================
//  COMANDO /start
// ============================================================
bot.onText(/\/start/, (msg) => {
  const nome = msg.from.first_name || 'cliente'
  bot.sendMessage(
    msg.chat.id,
    `👋 Olá, *${nome}*! Bem-vindo!\n\nSou o bot de vendas. Use os botões abaixo para navegar:`,
    { parse_mode: 'Markdown', ...tecladoInicio }
  )
})

// ============================================================
//  MENSAGENS DOS BOTÕES DO TECLADO
// ============================================================
bot.on('message', (msg) => {
  const chatId = msg.chat.id
  const texto = msg.text

  if (!texto || texto.startsWith('/')) return

  if (texto === '📋 Ver Produtos') {
    let lista = '🛍️ *Nossos Produtos:*\n\n'
    produtos.forEach(p => {
      lista += `*${p.nome}*\nR$ ${p.preco},00 — ${p.descricao}\n\n`
    })
    bot.sendMessage(chatId, lista, { parse_mode: 'Markdown', ...tecladoProdutos() })
    return
  }

  if (texto === '🛒 Meu Carrinho') {
    mostrarCarrinho(chatId, msg.from.id)
    return
  }

  if (texto === '❌ Limpar Carrinho') {
    carrinhos[msg.from.id] = []
    bot.sendMessage(chatId, '🗑️ Carrinho limpo!', tecladoInicio)
    return
  }

  if (texto === '✅ Finalizar Pedido') {
    finalizarPedido(chatId, msg.from.id, msg.from.first_name)
    return
  }
})

// ============================================================
//  CALLBACKS DOS BOTÕES INLINE
// ============================================================
bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id
  const userId = query.from.id
  const data = query.data

  if (data.startsWith('add_')) {
    const produtoId = parseInt(data.replace('add_', ''))
    const produto = produtos.find(p => p.id === produtoId)
    if (!produto) return

    const carrinho = getCarrinho(userId)
    const existente = carrinho.find(i => i.id === produtoId)
    if (existente) {
      existente.qty += 1
    } else {
      carrinho.push({ ...produto, qty: 1 })
    }

    bot.answerCallbackQuery(query.id, { text: `✅ ${produto.nome} adicionado!` })
    bot.sendMessage(
      chatId,
      `✅ *${produto.nome}* adicionado!\n\n🛒 Total: R$ ${totalCarrinho(userId)},00`,
      { parse_mode: 'Markdown', ...tecladoInicio }
    )
    return
  }

  if (data === 'ver_carrinho') {
    bot.answerCallbackQuery(query.id)
    mostrarCarrinho(chatId, userId)
    return
  }

  if (data === 'pagar_pix') {
    bot.answerCallbackQuery(query.id)
    gerarPix(chatId, userId)
    return
  }
})

// ============================================================
//  FUNÇÕES AUXILIARES
// ============================================================
function mostrarCarrinho(chatId, userId) {
  const carrinho = getCarrinho(userId)

  if (carrinho.length === 0) {
    bot.sendMessage(chatId, '🛒 Seu carrinho está vazio!\n\nUse *📋 Ver Produtos* para adicionar itens.', {
      parse_mode: 'Markdown',
      ...tecladoInicio,
    })
    return
  }

  let texto = '🛒 *Seu Carrinho:*\n\n'
  carrinho.forEach(item => {
    texto += `• ${item.nome} x${item.qty} — R$ ${item.preco * item.qty},00\n`
  })
  texto += `\n💰 *Total: R$ ${totalCarrinho(userId)},00*`

  bot.sendMessage(chatId, texto, { parse_mode: 'Markdown', ...tecladoInicio })
}

function finalizarPedido(chatId, userId, nome) {
  const carrinho = getCarrinho(userId)

  if (carrinho.length === 0) {
    bot.sendMessage(chatId, '⚠️ Seu carrinho está vazio!', tecladoInicio)
    return
  }

  let resumo = `🧾 *Resumo do Pedido — ${nome}*\n\n`
  carrinho.forEach(item => {
    resumo += `• ${item.nome} x${item.qty} — R$ ${item.preco * item.qty},00\n`
  })
  resumo += `\n💰 *Total: R$ ${totalCarrinho(userId)},00*`
  resumo += `\n\nEscolha como pagar:`

  bot.sendMessage(chatId, resumo, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        [{ text: '💠 Pagar com PIX', callback_data: 'pagar_pix' }],
      ],
    },
  })
}

async function gerarPix(chatId, userId) {
  const total = totalCarrinho(userId)

  if (total === 0) {
    bot.sendMessage(chatId, '⚠️ Carrinho vazio!', tecladoInicio)
    return
  }

  try {
    const payload = gerarPixPayload(PIX.chave, PIX.nome, PIX.cidade, total)
    const qrBuffer = await QRCode.toBuffer(payload, { width: 400 })

    await bot.sendPhoto(chatId, qrBuffer, {
      caption:
        `💠 *Pagamento via PIX*\n\n` +
        `💰 *Valor: R$ ${total},00*\n\n` +
        `📋 *Chave PIX:*\n\`${PIX.chave}\`\n\n` +
        `1️⃣ Abra o app do seu banco\n` +
        `2️⃣ Escaneie o QR Code acima\n` +
        `3️⃣ Ou copie a chave PIX\n\n` +
        `✅ Após pagar, envie o comprovante aqui!`,
      parse_mode: 'Markdown',
    })

    carrinhos[userId] = []
  } catch (err) {
    console.error('Erro ao gerar PIX:', err)
    bot.sendMessage(chatId, '❌ Erro ao gerar QR Code. Tente novamente.')
  }
}

console.log('🤖 Bot rodando...')