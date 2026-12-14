const TelegramBot = require('node-telegram-bot-api');
const bot = new TelegramBot(process.env.BOT_TOKEN, {
  polling: true,
  request: { agentOptions: { family: 4 } }
});

bot.on('polling_error', (err) => console.error('POLLING ERROR:', err.message));
bot.setMyCommands([
  { command: 'play', description: '🎮 ጌም ይጫወቱ' },
  { command: 'account', description: '💰 ሂሳብ ማረጋገጫ' },
  { command: 'deposit', description: '📥 ገቢ ማድረግ' },
  { command: 'withdraw', description: '📤 ወጪ ማድረጊያ' },
  { command: 'invite', description: '🎁 ጓደኛ ጋብዝ (10 ETB)' }
]).catch((err) => console.error('CMD ERROR:', err.message));
const pendingRef = {};
bot.onText(/\/start(?:\s+(\S+))?/, (msg, match) => {
  if (match && match[1]) pendingRef[msg.from.id] = match[1];
  bot.sendPhoto(msg.chat.id, require('fs').readdirSync('.').find(f => /\.(jpg|jpeg)$/i.test(f)) || "./logo.jpg", {
    caption: "🎱 እንኳን ወደ ፈታ ቢንጎ (Feta Bingo) በደህና መጡ!\n\n🏆 በ 10 ብር ካርቴላ በመግዛት 70% ሽልማት ያሸንፉ!\n⚡ ፈጣን Telebirr Deposit & Withdraw\n🎁 ጓደኞችዎን ሲጋብዙ 10 ETB ቦነስ!\n\nለመመዝገብ እባክዎ ከታች ያለውን ቁልፍ በመንካት ስልክ ቁጥርዎን ይላኩ፦",
    reply_markup: {
      keyboard: [[{ text: "📱 ስልክ ቁጥሬን ላክ (Register)", request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true
    }
  }).catch((err) => console.error('SEND ERROR:', err.message));
});
const WEB_APP_URL = "https://adeybb.github.io/my-feta-/";

bot.onText(/\/play/, (msg) => {
  bot.sendMessage(msg.chat.id, "🎱 ጨዋታውን ለመጀመር ከታች ያለውን ቁልፍ ይጫኑ፦", {
    reply_markup: {
      inline_keyboard: [[{ text: "🎮 ፈታ ቢንጎ ተጫወት", web_app: { url: WEB_APP_URL } }]]
    }
  }).catch((err) => console.error("PLAY ERROR:", err.message));
});

bot.onText(/\/account/, async (msg) => {
  try {
    const tgUser = "tg_" + msg.from.id;
    const rows = await sbReq(`wallets?username=eq.${tgUser}&select=balance`);
    if (!rows || rows.length === 0) {
      return bot.sendMessage(msg.chat.id, "⚠️ መጀመሪያ /start ብለው ስልክ ቁጥርዎን ያጋሩ።");
    }
    bot.sendMessage(msg.chat.id, `💰 ያለዎት ባለንስ፦ ${Number(rows[0].balance).toFixed(2)} ETB`, {
      reply_markup: {
        inline_keyboard: [[{ text: "📊 ሙሉ ሂሳብ ክፈት", web_app: { url: WEB_APP_URL } }]]
      }
    });
  } catch (e) {
    console.error("ACCOUNT ERROR:", e.message);
  }
});

bot.onText(/\/deposit/, (msg) => {
  bot.sendMessage(msg.chat.id, "📥 ገቢ (Deposit) ለማድረግ ከታች ያለውን ቁልፍ ተጭነው «ዴፖዚት» የሚለውን ይምረጡ፦", {
    reply_markup: {
      inline_keyboard: [[{ text: "📥 ዴፖዚት አድርግ", web_app: { url: WEB_APP_URL } }]]
    }
  }).catch((err) => console.error("DEPOSIT ERROR:", err.message));
});

bot.onText(/\/withdraw/, (msg) => {
  bot.sendMessage(msg.chat.id, "📤 ወጪ (Withdraw) ለማድረግ ከታች ያለውን ቁልፍ ተጭነው «ዊዝድሮ» የሚለውን ይምረጡ፦", {
    reply_markup: {
      inline_keyboard: [[{ text: "📤 ዊዝድሮ አድርግ", web_app: { url: WEB_APP_URL } }]]
    }
  }).catch((err) => console.error("WITHDRAW ERROR:", err.message));
});
bot.onText(/\/invite/, (msg) => {
  const link = `https://t.me/Adey_feta_app_bot?start=${msg.from.id}`;
  const shareText = encodeURIComponent(`🎱 ወደ ፈታ ቢንጎ (Feta Bingo) ይቀላቀሉ! በ 10 ብር ካርቴላ 80% ሽልማት ያሸንፉ!`);
  bot.sendMessage(msg.chat.id, `🎁 *ጓደኛ ጋብዘው 10 ETB ቦነስ ያግኙ!*\n\nይህን የግብዣ ሊንክዎን ለጓደኞችዎ ይላኩ። በሊንክዎ ሲመዘገቡ *10 ETB* ወደ Play Wallet ይገባልዎታል፦\n\n\`${link}\``, {
    parse_mode: "Markdown",
    reply_markup: {
      inline_keyboard: [[{ text: "📤 ለጓደኛ ላክ (Share)", url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${shareText}` }]]
    }
  }).catch((err) => console.error("INVITE ERROR:", err.message));
});
bot.on('contact', async (msg) => {
  try {
    const phone = msg.contact.phone_number;
    const fullName = [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(" ");
    const tgUser = "tg_" + msg.from.id;
    const existing = await sbReq(`wallets?username=eq.${tgUser}&select=id`);
    if (existing && existing.length > 0) {
      await sbReq(`wallets?id=eq.${existing[0].id}`, "PATCH", { phone, full_name: fullName });
    } else {
      await sbReq("wallets", "POST", { user_id: String(msg.from.id), username: tgUser, phone, full_name: fullName, balance: 0, play_balance: 0 });
      const refId = pendingRef[msg.from.id];
      if (refId && refId !== String(msg.from.id)) {
        const rw = await sbReq(`wallets?or=(user_id.eq.${encodeURIComponent(refId)},username.eq.tg_${encodeURIComponent(refId)})&limit=1`);
        if (Array.isArray(rw) && rw[0]) {
          await sbReq(`wallets?id=eq.${rw[0].id}`, "PATCH", { play_balance: Number(rw[0].play_balance || 0) + 10 });
          await sbReq("transactions", "POST", { wallet_id: rw[0].id, tx_type: "bonus", amount: 10, detail: `Referral: ${fullName}` });
          bot.sendMessage(refId, `🎁 ${fullName} በግብዣ ሊንክዎ ስለተመዘገበ 10 ETB ቦነስ ወደ Play Wallet ገብቶልዎታል!`).catch(() => {});
        }
        delete pendingRef[msg.from.id];
      }
    }
    await bot.sendMessage(msg.chat.id, `✅ እንኳን ደህና መጡ ${fullName}!\nስልክ ቁጥርዎ (${phone}) ተመዝግቧል።`, { reply_markup: { remove_keyboard: true } });
    await bot.sendMessage(msg.chat.id, "👇 አሁን መጫወት ይችላሉ፦", { reply_markup: { inline_keyboard: [[{ text: "🎱 ጨዋታ ክፈት", web_app: { url: WEB_APP_URL } }]] } });
  } catch (err) {
    console.error('CONTACT ERROR:', err.message);
  }
});

const http = require('http')

const SB_URL = "https://njvpyyemxvjrvbijrnqr.supabase.co";
const SB_KEY = process.env.SUPABASE_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qdnB5eWVteHZqcnZiaWpybnFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjY4MzIsImV4cCI6MjExMjY0MjgzMn0.y7oSDQeXO9xFGuwQi8Ne7A9BOOtLl_fwOwgPPveGusc";
const MY_PHONE = "0945212390";

async function sbReq(path, method = "GET", body = null) {
  const res = await fetch(`${SB_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: body ? JSON.stringify(body) : null
  });
  return res.json();
}
const game = { roundId: 1, phase: "waiting", sec: 45, takenNums: [], prize: 0, bonusPot: 0, calledBalls: [], winner: null, tick: 0 };
function resetGame() {
  game.roundId++; game.phase = "waiting"; game.sec = 45;
  game.takenNums = []; game.prize = game.bonusPot; game.calledBalls = []; game.winner = null; game.tick = 0;
}
setInterval(() => {
  if (game.phase === "waiting") {
    game.sec--;
    if (game.sec <= 0) {
      if (game.takenNums.length === 0) game.sec = 45;
      else { game.phase = "playing"; game.tick = 0; }
    }
  } else if (game.phase === "playing") {
    game.tick++;
    if (game.tick % 3 === 1) {
      if (game.calledBalls.length >= 75) { resetGame(); return; }
      let n; do { n = Math.floor(Math.random() * 75) + 1; } while (game.calledBalls.includes(n));
      game.calledBalls.push(n);
    }
  }
}, 1000);
http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
if (req.method === "GET" && req.url === "/game-state") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(game));
  }
  if (req.method === "POST" && (req.url === "/buy-cards" || req.url === "/claim-win" || req.url === "/set-bonus")) {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", () => {
      try {
        const d = JSON.parse(raw || "{}");
        res.writeHead(200, { "Content-Type": "application/json" });
        if (req.url === "/buy-cards") {
          if (game.phase !== "waiting") return res.end(JSON.stringify({ ok: false, reason: "Round started" }));
          const nums = Array.isArray(d.nums) ? d.nums.map(Number) : [];
          if (nums.some(n => game.takenNums.includes(n))) return res.end(JSON.stringify({ ok: false, reason: "Card taken" }));
          game.takenNums.push(...nums);
          game.prize += Number(d.prizeAdd || 0);
          return res.end(JSON.stringify({ ok: true, game }));
        }
        if (req.url === "/claim-win") {
          if (game.phase !== "playing" || game.winner) return res.end(JSON.stringify({ ok: false }));
          const winAmt = game.prize > 0 ? game.prize : 7;
          game.winner = { name: d.name || "Player", cardNum: d.cardNum, amount: winAmt };
          game.phase = "ended";
          setTimeout(resetGame, 4000);
          return res.end(JSON.stringify({ ok: true, amount: winAmt, game }));
        }
        if (req.url === "/set-bonus") {
      if (String(d.pin) !== "4521") return res.end(JSON.stringify({ ok: false }));
      const nextBonus = Math.max(0, Number(d.bonus || 0));
      game.prize = Math.max(0, (game.prize - game.bonusPot) + nextBonus);
      game.bonusPot = nextBonus;
      return res.end(JSON.stringify({ ok: true, bonusPot: game.bonusPot, prize: game.prize }));
    }
      } catch (e) { res.writeHead(400); res.end(JSON.stringify({ ok: false })); }
    });
    return;
  }
  if (req.method === "POST" && req.url === "/verify-telebirr") {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", async () => {
      try {
        const d = JSON.parse(raw || "{}");
        const rawRef = String(d.tx_ref || d.sms || "").trim();
        const refMatch = rawRef.match(/\b([A-Z0-9]{8,14})\b/);
        const cleanRef = refMatch ? refMatch[1] : rawRef.replace(/[^A-Za-z0-9]/g, "");
        if (!cleanRef) return res.end(JSON.stringify({ ok: false, reason: "Invalid ID" }));
        const used = await sbReq(`deposit_requests?tx_ref=eq.${cleanRef}&status=eq.approved`);
        if (Array.isArray(used) && used.length > 0) return res.end(JSON.stringify({ ok: false, reason: "ይህ ID ቀድሞውኑ ጥቅም ላይ ውሏል!" }));
        const r = await fetch(`https://transactioninfo.ethiotelecom.et/receipt/${cleanRef}`);
        const html = await r.text();
        const hasPhone = html.includes(MY_PHONE) || html.includes("251945212390");
        const amtMatch = html.match(/Settled Amount[\s\S]{0,120}?([0-9]+(?:\.[0-9]+)?)\s*Birr/i) || html.match(/([0-9]+(?:\.[0-9]+)?)\s*ETB/i);
        if (!hasPhone || !amtMatch) return res.end(JSON.stringify({ ok: false, reason: "ረሲቱ አልተገኘም — ወደ Admin ይላካል።" }));
        const amount = parseFloat(amtMatch[1]);
        const uid = String(d.user_id || ""), uname = String(d.username || "");
        let wallets = await sbReq(`wallets?or=(user_id.eq.${encodeURIComponent(uid)},username.eq.${encodeURIComponent(uname)})&limit=1`);
        let w = Array.isArray(wallets) ? wallets[0] : null;
        if (!w) {
          const created = await sbReq("wallets", "POST", { user_id: uid, username: uname || ("tg_" + uid), balance: 0, play_balance: 0, total_deposited: 0, total_withdrawn: 0 });
          w = created[0];
        }
        await sbReq(`wallets?id=eq.${w.id}`, "PATCH", { play_balance: Number(w.play_balance || 0) + amount, total_deposited: Number(w.total_deposited || 0) + amount });
        await sbReq("transactions", "POST", { wallet_id: w.id, tx_type: "deposit", amount, detail: `Auto Telebirr (${cleanRef})` });
        await sbReq("deposit_requests", "POST", { username: w.username || uname, method: "Telebirr", amount, tx_ref: cleanRef, status: "approved" });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, amount }));
      } catch (e) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, reason: e.message }));
      }
    });
  } else {
    res.writeHead(200); res.end("Feta Bingo Server OK");
  }
}).listen(process.env.PORT || 3000);
