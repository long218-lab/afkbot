// Bot AFK tự vào server Minecraft, giữ server không bị đánh dấu offline
// Tự reconnect khi rớt mạng / bị kick, tự đăng ký/đăng nhập (AuthMe...),
// và di chuyển có nhận thức nhẹ (tránh hố / lava / tường)
// Chạy bằng Node.js: npm install rồi node index.js

const mineflayer = require('mineflayer')
const express = require('express')

// Web server nhỏ để Render nhận ra có dịch vụ đang chạy,
// và để UptimeRobot ping giữ cho bot không bị ngủ
const app = express()
app.get('/', (req, res) => res.send('Bot đang hoạt động 🚀'))
app.listen(process.env.PORT || 3000, () => {
  console.log('🌐 Web server đang chạy, sẵn sàng cho UptimeRobot ping')
})

// ===== CHỈNH THÔNG TIN SERVER Ở ĐÂY =====
const HOST = 'shadowrealm-smp.mcsh.gg'   // Domain server
const PORT = 25565                        // Port mặc định, đổi nếu server dùng port khác
const USERNAME = 'ShadowKeeper01'         // Tên bot trong game, đặt tùy ý

// Nếu server có plugin đăng nhập (AuthMe, LoginSecurity...), đặt mật khẩu ở đây.
// Bot sẽ tự gõ /register và /login bằng mật khẩu này sau khi vào server.
const AUTH_PASSWORD = 'MatKhauBotAfk123'
// =========================================

const RECONNECT_DELAY_MS = 60000 // 60 giây trước khi vào lại, tránh bị tính spam
let reconnectTimer = null
let antiAfkTimer = null

function scheduleReconnect(reason) {
  if (reconnectTimer) return // tránh đặt lịch trùng
  console.log(`🔁 ${reason} — thử kết nối lại sau ${RECONNECT_DELAY_MS / 1000}s...`)
  if (antiAfkTimer) {
    clearInterval(antiAfkTimer)
    antiAfkTimer = null
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    createBot()
  }, RECONNECT_DELAY_MS)
}

function createBot() {
  let bot
  try {
    bot = mineflayer.createBot({
      host: HOST,
      port: PORT,
      username: USERNAME,
      version: false,  // tự nhận phiên bản server
      auth: 'offline'  // dùng cho server cho phép tài khoản offline/cracked
    })
  } catch (e) {
    scheduleReconnect('Không tạo được bot: ' + e.message)
    return
  }

  // Cờ đánh dấu đã gửi lệnh nào rồi, để không gửi trùng từ 2 nguồn
  // (tin nhắn server + hẹn giờ chủ động) trong cùng một lần vào server
  let registerSent = false
  let loginSent = false

  bot.once('spawn', () => {
    console.log('✅ Bot đã vào server!')
    registerSent = false
    loginSent = false
    startAntiAfk(bot)
  })

  // Nghe tin nhắn từ server (thường AuthMe sẽ nhắc đăng nhập/đăng ký ở đây)
  bot.on('message', (jsonMsg) => {
    const text = jsonMsg.toString().toLowerCase()
    console.log('💬', jsonMsg.toString())

    if (!registerSent && (text.includes('register') || text.includes('đăng ký'))) {
      registerSent = true
      bot.chat(`/register ${AUTH_PASSWORD} ${AUTH_PASSWORD}`)
      console.log('📝 Đã gửi lệnh /register')
    } else if (!loginSent && (text.includes('login') || text.includes('đăng nhập'))) {
      loginSent = true
      bot.chat(`/login ${AUTH_PASSWORD}`)
      console.log('🔑 Đã gửi lệnh /login')
    }
  })

  // Nếu sau 6 giây server vẫn chưa gửi tin nhắn nhắc nào (một số plugin
  // chỉ hiện trên actionbar/title, bot không đọc được), tự gõ dự phòng
  setTimeout(() => {
    if (!registerSent) {
      registerSent = true
      bot.chat(`/register ${AUTH_PASSWORD} ${AUTH_PASSWORD}`)
      console.log('📝 (dự phòng) Đã gửi lệnh /register')
    }
  }, 6000)

  setTimeout(() => {
    if (!loginSent) {
      loginSent = true
      bot.chat(`/login ${AUTH_PASSWORD}`)
      console.log('🔑 (dự phòng) Đã gửi lệnh /login')
    }
  }, 9000)

  bot.on('kicked', (reason) => {
    scheduleReconnect('Bị kick: ' + JSON.stringify(reason))
  })

  bot.on('error', (err) => {
    console.log('⚠️ Lỗi:', err.message)
  })

  bot.on('end', () => {
    scheduleReconnect('Mất kết nối')
  })
}

// Di chuyển "có nhận thức nhẹ": trước khi bước, kiểm tra khối ngay phía
// trước và phía dưới điểm đó, tránh bước vào hố sâu, lava hoặc tường chắn
function startAntiAfk(bot) {
  const DANGEROUS = new Set(['lava', 'fire', 'cactus', 'magma_block'])

  function isSafeAhead(dx, dz) {
    try {
      const pos = bot.entity.position
      const feetBelow = bot.blockAt(pos.offset(dx, -1, dz))
      const atFeet = bot.blockAt(pos.offset(dx, 0, dz))
      const atHead = bot.blockAt(pos.offset(dx, 1, dz))

      if (!feetBelow || !atFeet || !atHead) return false
      if (feetBelow.name === 'air') return false
      if (DANGEROUS.has(feetBelow.name) || DANGEROUS.has(atFeet.name)) return false
      if (atFeet.boundingBox === 'block' || atHead.boundingBox === 'block') return false

      return true
    } catch (e) {
      return false
    }
  }

  antiAfkTimer = setInterval(() => {
    if (!bot.entity) return
    try {
      const yaw = Math.random() * Math.PI * 2
      bot.look(yaw, 0, true)

      const dx = Math.round(Math.cos(yaw))
      const dz = Math.round(Math.sin(yaw))

      if (isSafeAhead(dx, dz)) {
        bot.setControlState('forward', true)
        setTimeout(() => bot.setControlState('forward', false), 600)
      } else {
        bot.setControlState('jump', true)
        setTimeout(() => bot.setControlState('jump', false), 400)
      }
    } catch (e) {
      // bỏ qua lỗi nhỏ
    }
  }, 3000) // mỗi 3 giây
}

createBot()
