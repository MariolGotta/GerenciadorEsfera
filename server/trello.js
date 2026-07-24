const axios = require('axios')
const db = require('./database')

let pollInterval = null
let cardSnapshot = {} // { cardId: listId }
let broadcastFn = null

function setBroadcast(fn) {
  broadcastFn = fn
}

function startTrelloPoller() {
  // Initial poll after 5s (let server fully start)
  setTimeout(poll, 5000)
  pollInterval = setInterval(poll, 60 * 1000)
  console.log('[Trello] Monitoramento iniciado (intervalo: 60s)')
}

function stopTrelloPoller() {
  if (pollInterval) clearInterval(pollInterval)
  console.log('[Trello] Monitoramento encerrado')
}

async function poll() {
  try {
    const apiKey = db.getSetting('trello_api_key')
    const token  = db.getSetting('trello_token')
    const boardId = db.getSetting('trello_board_id')

    if (!apiKey || !token || !boardId) return

    const [cardsRes, listsRes] = await Promise.all([
      axios.get(`https://api.trello.com/1/boards/${boardId}/cards`, {
        params: { key: apiKey, token, fields: 'id,name,idList' },
        timeout: 10000
      }),
      axios.get(`https://api.trello.com/1/boards/${boardId}/lists`, {
        params: { key: apiKey, token, fields: 'id,name' },
        timeout: 10000
      })
    ])

    const listMap = {}
    listsRes.data.forEach(l => { listMap[l.id] = l.name })

    const newSnapshot = {}

    for (const card of cardsRes.data) {
      newSnapshot[card.id] = card.idList

      if (cardSnapshot[card.id] && cardSnapshot[card.id] !== card.idList) {
        const fromList = listMap[cardSnapshot[card.id]] || cardSnapshot[card.id]
        const toList   = listMap[card.idList] || card.idList

        const eventId = db.insertTrelloEvent({
          card_id:   card.id,
          card_name: card.name,
          from_list: fromList,
          to_list:   toList
        })

        db.updateProjectList(card.id, card.idList, toList)

        if (broadcastFn) {
          broadcastFn('cardMoved', {
            id: eventId,
            cardId:    card.id,
            cardName:  card.name,
            fromList,
            toList,
            timestamp: new Date().toISOString()
          })
        }

        console.log(`[Trello] Card movido: "${card.name}" → ${toList}`)

      }
    }

    cardSnapshot = newSnapshot
  } catch (err) {
    if (err.response?.status === 401) {
      console.error('[Trello] Credenciais inválidas. Verifique API Key e Token nas Configurações.')
    } else {
      console.error('[Trello] Erro no polling:', err.message)
    }
  }
}

async function fetchAllCards() {
  const apiKey  = db.getSetting('trello_api_key')
  const token   = db.getSetting('trello_token')
  const boardId = db.getSetting('trello_board_id')

  if (!apiKey || !token || !boardId) {
    throw new Error('Trello não configurado. Vá em Configurações.')
  }

  const [cardsRes, listsRes] = await Promise.all([
    axios.get(`https://api.trello.com/1/boards/${boardId}/cards`, {
      params: { key: apiKey, token, fields: 'id,name,idList,desc,due,dateLastActivity' },
      timeout: 10000
    }),
    axios.get(`https://api.trello.com/1/boards/${boardId}/lists`, {
      params: { key: apiKey, token, fields: 'id,name' },
      timeout: 10000
    })
  ])

  const listMap = {}
  const listOrder = {}
  listsRes.data.forEach((l, i) => {
    listMap[l.id] = l.name
    listOrder[l.id] = i
  })

  const cards = cardsRes.data.map(card => {
    const project = db.getDb()
      .prepare('SELECT client_id FROM projects WHERE trello_card_id = ?')
      .get(card.id)
    return {
      id:        card.id,
      name:      card.name,
      desc:      card.desc,
      due:       card.due,
      listId:    card.idList,
      listName:  listMap[card.idList] || 'Sem lista',
      listOrder: listOrder[card.idList] ?? 999,
      client_id: project?.client_id || null
    }
  })

  const lists = listsRes.data.map(l => ({ id: l.id, name: l.name }))

  return { cards, lists }
}

module.exports = { setBroadcast, startTrelloPoller, stopTrelloPoller, fetchAllCards, poll }
