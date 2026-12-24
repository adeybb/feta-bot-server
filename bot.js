const TelegramBot = require('node-telegram-bot-api');
const fs = require('fs');
const http = require('http');

const WEB_APP_URL = "https://adeybb.github.io/my-feta-/";
const SB_URL = "https://njvpyyemxvjrvbijrnqr.supabase.co";
const SB_KEY = process.env.SUPABASE_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qdnB5eWVteHZqcnZiaWpybnFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwNjY4MzIsImV4cCI6MjExMjY0MjgzMn0.y7oSDQeXO9xFGuwQi8Ne7A9BOOtLl_fwOwgPPveGusc";
const MY_PHONE = "0945212390";
const MY_NAME = "Yibrah";
const MIN_DEPOSIT = 10;
const CARD_PRICE = 10;
const INVITE_BONUS = 10;
const WELCOME_BONUS = 10;
const SMS_SECRET = process.env.SMS_SECRET || "FETA4521";
const OWNER_ID = "7833483510";
const CHANNEL_URL = "https://t.me/fetabingo_et";

// Scheduled Deposit Bonus Promo (evaluated in Africa/Addis_Ababa UTC+3)
let depositBonusCfg = {
  enabled: false,
  pct: 30,
  minAmount: 100,
  day: "all",       // "all" or 0(Sun)..6(Sat)
  startTime: "18:30", // 24h EAT (12:30 ምሽት)
  endTime: "21:00"    // 24h EAT (3:00 ምሽት)
};

function getEatNow() {
  const now = new Date();
  const eatMs = now.getTime() + (now.getTimezoneOffset() * 60000) + (3 * 3600000);
  return new Date(eatMs);
}

function calcDepositBonus(amount) {
  if (!depositBonusCfg.enabled || !depositBonusCfg.pct || depositBonusCfg.pct <= 0) return { bonus: 0, pct: 0 };
  const minAmt = Number(depositBonusCfg.minAmount || 0);
  if (amount < minAmt) return { bonus: 0, pct: 0 };

  const eat = getEatNow();
  if (depositBonusCfg.day !== "all" && String(eat.getDay()) !== String(depositBonusCfg.day)) {
    return { bonus: 0, pct: 0 };
  }
  const curMins = eat.getHours() * 60 + eat.getMinutes();
  const [sh, sm] = String(depositBonusCfg.startTime || "00:00").split(":").map(Number);
  const [eh, em] = String(depositBonusCfg.endTime || "23:59").split(":").map(Number);
  const startMins = (sh || 0) * 60 + (sm || 0);
  const endMins = (eh || 0) * 60 + (em || 0);
  const inWindow = startMins <= endMins
    ? (curMins >= startMins && curMins <= endMins)
    : (curMins >= startMins || curMins <= endMins);
  if (!inWindow) return { bonus: 0, pct: 0 };

  const pct = Math.max(0, Math.min(200, Number(depositBonusCfg.pct || 0)));
  const bonus = Number(((amount * pct) / 100).toFixed(2));
  return { bonus, pct };
}

function extractTelebirrRef(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  const urlMatch = s.match(/\/receipt\/([A-Z0-9]{6,20})/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const labelMatch = s.match(/transaction\s*(?:number|id|no\.?|ref)[:\s#]*([A-Z0-9]{6,20})/i);
  if (labelMatch) return labelMatch[1].toUpperCase();
  const tokens = s.match(/\b([A-Z0-9]{8,14})\b/gi) || [];
  const alphaNum = tokens.find(t => /[A-Za-z]/.test(t) && /\d/.test(t));
  if (alphaNum) return alphaNum.toUpperCase();
  if (tokens.length > 0) return tokens[0].toUpperCase();
  return s.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

function extractTelebirrAmount(text) {
  const s = String(text || "");
  const patterns = [
    /(?:received|credited|ተቀብለዋል|ገብቷል)[\s\S]{0,40}?(?:ETB|Birr|ብር)?\s*([0-9,]+(?:\.[0-9]+)?)/i,
    /(?:ETB|Birr|ብር)\s*([0-9,]+(?:\.[0-9]+)?)/i,
    /([0-9,]+(?:\.[0-9]+)?)\s*(?:ETB|Birr|ብር)/i
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) {
      const val = parseFloat(String(m[1]).replace(/,/g, ""));
      if (val && val > 0) return val;
    }
  }
  return 0;
}

async function creditDepositToWallet({ uid, uname, amount, cleanRef, detailPrefix, existingReqId }) {
  const ors = [];
  if (uid) ors.push(`user_id.eq.${encodeURIComponent(uid)}`);
  if (uname) ors.push(`username.eq.${encodeURIComponent(uname)}`);
  let w = null;
  if (ors.length > 0) {
    const wallets = await sbReq(`wallets?or=(${ors.join(",")})&limit=1`);
    w = Array.isArray(wallets) ? wallets[0] : null;
  }
  if (!w) {
    const fallbackUser = uname || (uid ? "tg_" + uid : "player_" + cleanRef);
    const created = await sbReq("wallets", "POST", {
      user_id: uid || "",
      username: fallbackUser,
      balance: 0,
      play_balance: 0,
      total_deposited: 0,
      total_withdrawn: 0
    });
    w = Array.isArray(created) ? created[0] : null;
  }
  if (!w) throw new Error("Wallet lookup failed");

  const { bonus: promoBonus, pct: promoPct } = calcDepositBonus(amount);
  const nextPlay = Number((Number(w.play_balance || 0) + amount + promoBonus).toFixed(2));
  const nextDep = Number((Number(w.total_deposited || 0) + amount).toFixed(2));
  await sbReq(`wallets?id=eq.${w.id}`, "PATCH", {
    play_balance: nextPlay,
    total_deposited: nextDep
  });
  await sbReq("transactions", "POST", {
    wallet_id: w.id,
    tx_type: "deposit",
    amount,
    detail: `${detailPrefix} (${cleanRef})`
  });
  if (promoBonus > 0) {
    await sbReq("transactions", "POST", {
      wallet_id: w.id,
      tx_type: "bonus",
      amount: promoBonus,
      detail: `Deposit Bonus ${promoPct}% (${cleanRef})`
    }).catch(() => {});
  }

  if (existingReqId) {
    await sbReq(`deposit_requests?id=eq.${existingReqId}`, "PATCH", {
      username: w.username || uname || ("tg_" + uid),
      amount,
      status: "approved"
    });
  } else {
    await sbReq("deposit_requests", "POST", {
      username: w.username || uname || ("tg_" + uid),
      method: "Telebirr",
      amount,
      tx_ref: cleanRef,
      status: "approved"
    });
  }
  return Object.assign({}, w, { promoBonus, promoPct });
}

const bot = new TelegramBot(process.env.BOT_TOKEN, {
  polling: true,
  request: { agentOptions: { family: 4 } }
});

bot.on('polling_error', (err) => console.error('POLLING ERROR:', err.message));
bot.setMyCommands([
  { command: 'play', description: '🎮 ጌም ይጫወቱ' },
  { command: 'account', description: '💰 ሂሳብ ማረጋገጫ' },
  { command: 'deposit', description: '📥 ገቢ (50 ETB+)' },
  { command: 'withdraw', description: '📤 ወጪ (100 ETB+)' },
  { command: 'invite', description: '🔗 ጋብዝ & አግኝ (+10 ETB)' }
]).catch((err) => console.error('CMD ERROR:', err.message));

const pendingRef = {};
const userLang = {};

function getMainMenu(lang = 'am') {
  if (lang === 'en') {
    return {
      resize_keyboard: true,
      keyboard: [
        [{ text: "🎮 ጌም ይጫወቱ (PLAY)", web_app: { url: WEB_APP_URL } }],
        [{ text: "👤 ፕሮፋይል" }, { text: "💰 ሂሳብ" }],
        [{ text: "📥 ገቢ (Deposit)" }, { text: "📤 ወጪ (Withdraw)" }],
        [{ text: "🔗 ጋብዝ & አግኝ" }],
        [{ text: "🎟️ ፕሮሞ ኮድ" }, { text: "🌐 ቋንቋ (Language)" }]
      ]
    };
  }
  return {
    resize_keyboard: true,
    keyboard: [
      [{ text: "🎮 ጌም ይጫወቱ (PLAY)", web_app: { url: WEB_APP_URL } }],
      [{ text: "👤 ፕሮፋይል" }, { text: "💰 ሂሳብ" }],
      [{ text: "📥 ገቢ (Deposit)" }, { text: "📤 ወጪ (Withdraw)" }],
      [{ text: "🔗 ጋብዝ & አግኝ" }],
      [{ text: "🎟️ ፕሮሞ ኮድ" }, { text: "🌐 ቋንቋ (Language)" }]
    ]
  };
}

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

async function getWalletByTg(tgId) {
  const uid = String(tgId);
  const tgUser = "tg_" + uid;
  const rows = await sbReq(`wallets?or=(user_id.eq.${encodeURIComponent(uid)},username.eq.${encodeURIComponent(tgUser)})&limit=5`).catch(() => []);
  if (!Array.isArray(rows) || rows.length === 0) return null;
  rows.sort((a, b) => (Number(b.balance || 0) + Number(b.play_balance || 0)) - (Number(a.balance || 0) + Number(a.play_balance || 0)));
  return rows[0];
}

function sendAccountSummary(chatId, w) {
  const name = w.full_name || w.username || "Player";
  const phone = w.phone || "-";
  const playBal = Number(w.play_balance || 0).toFixed(2);
  const mainBal = Number(w.balance || 0).toFixed(2);
  const msg =
    `🔹 ስም: ${name}\n` +
    `🔹 ስልክ: ${phone}\n\n` +
    `💰 መጫወቻ ሂሳብ (Play): ${playBal} ETB\n` +
    `💰 ዋና ሂሳብ (Main): ${mainBal} ETB\n\n` +
    `👇 ጨዋታውን ለመጀመር ቢያንስ ${MIN_DEPOSIT} ETB ዲፖዚት አድርገው «🎮 ጌም ይጫወቱ (PLAY)» የሚለውን ይጫኑ።\n\n` +
    `📢 ቻናላችን: ${CHANNEL_URL}`;
  return bot.sendMessage(chatId, msg, { reply_markup: getMainMenu(userLang[chatId]) });
}

function sendProfile(chatId, tgId) {
  return getWalletByTg(tgId).then((w) => {
    if (!w) {
      return bot.sendMessage(chatId, "⚠️ መጀመሪያ /start ብለው ስልክ ቁጥርዎን ያጋሩ።");
    }
    const name = w.full_name || w.username || "Player";
    const phone = w.phone || "-";
    const dep = Number(w.total_deposited || 0).toFixed(2);
    const won = Number(w.total_won || 0).toFixed(2);
    const playBal = Number(w.play_balance || 0).toFixed(2);
    const mainBal = Number(w.balance || 0).toFixed(2);
    return bot.sendMessage(
      chatId,
      `👤 *ፕሮፋይል*\n\n` +
      `🔹 ስም: ${name}\n` +
      `🔹 ስልክ: ${phone}\n` +
      `🆔 ID: \`${tgId}\`\n\n` +
      `💰 መጫወቻ ሂሳብ (Play): ${playBal} ETB\n` +
      `💰 ዋና ሂሳብ (Main): ${mainBal} ETB\n` +
      `📥 ጠቅላላ ዲፖዚት: ${dep} ETB\n` +
      `🏆 ጠቅላላ ድል: ${won} ETB`,
      { parse_mode: "Markdown", reply_markup: getMainMenu(userLang[chatId]) }
    );
  }).catch((e) => console.error("PROFILE ERROR:", e.message));
}

function sendAccount(chatId, tgId) {
  return getWalletByTg(tgId).then((w) => {
    if (!w) {
      return bot.sendMessage(chatId, "⚠️ መጀመሪያ /start ብለው ስልክ ቁጥርዎን ያጋሩ።");
    }
    const playBal = Number(w.play_balance || 0).toFixed(2);
    const mainBal = Number(w.balance || 0).toFixed(2);
    return bot.sendMessage(
      chatId,
      `💰 *የሂሳብ ሁኔታ*\n\n` +
      `🎮 Play Wallet: ${playBal} ETB\n` +
      `💵 Main Wallet: ${mainBal} ETB\n\n` +
      `ℹ️ ለመጫወት ቢያንስ ${MIN_DEPOSIT} ETB ዲፖዚት ያድርጉ። ወጪ (Withdraw) ከ100 ETB ጀምሮ ይፈቀዳል።`,
      {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [[{ text: "📊 ሙሉ ሂሳብ ክፈት", web_app: { url: WEB_APP_URL } }]]
        }
      }
    );
  }).catch((e) => console.error("ACCOUNT ERROR:", e.message));
}

function sendDeposit(chatId) {
  return bot.sendMessage(
    chatId,
    `⚡ *ፈታ ቢንጎ — ፈጣን ገቢ (Deposit)*\n\n` +
    `አሁን የሚሰራው የክፍያ መንገድ Telebirr ብቻ ነው። ለመቀጠል ከታች ይምረጡ፦`,
    {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [[{ text: "📱 Telebirr (ከ50 ETB ጀምሮ)", callback_data: "dep_telebirr" }]]
      }
    }
  ).catch((err) => console.error("DEPOSIT ERROR:", err.message));
}

function sendWithdraw(chatId) {
  return bot.sendMessage(
    chatId,
    `💸 *ፈታ ቢንጎ — ወጪ (Withdraw)*\n\n` +
    `ያሸነፉትን ገንዘብ የሚቀበሉበትን መንገድ ይምረጡ (ዝቅተኛ: *100 ETB*)፦`,
    {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "📱 Telebirr", callback_data: "with_telebirr" },
            { text: "🏦 CBE", callback_data: "with_cbe" }
          ]
        ]
      }
    }
  ).catch((err) => console.error("WITHDRAW ERROR:", err.message));
}

async function sendInvite(chatId, tgId) {
  const link = `https://t.me/Adey_feta_app_bot?start=${tgId}`;
  const shareText = encodeURIComponent(`🎱 ፈታ ቢንጎን ይሞክሩ! በ ${CARD_PRICE} ETB ካርቴላ 70% የጨዋታ ሽልማት ያሸንፉ!`);
  let invitedCount = 0;
  let playBal = 0;
  try {
    const [invRows, w] = await Promise.all([
      sbReq(`wallets?select=id&referred_by=eq.${encodeURIComponent(String(tgId))}`).catch(() => []),
      getWalletByTg(tgId).catch(() => null)
    ]);
    if (Array.isArray(invRows)) invitedCount = invRows.length;
    if (w) playBal = Number(w.play_balance || 0);
  } catch (e) {}
  return bot.sendMessage(
    chatId,
    `🎯 *ፈታ ቢንጎ — አብረው ይጫወቱ፣ ${INVITE_BONUS} ETB ያግኙ!*\n\n` +
    `የግል ሊንክዎን ለጓደኞችዎ ያጋሩ። እነሱ ሲመዘገቡ *${INVITE_BONUS} ETB* ቀጥታ ወደ Play Walletዎ ይጨመራል።\n\n` +
    `🔗 \`${link}\`\n\n` +
    `👥 የጋበዟቸው: *${invitedCount}*\n` +
    `🎮 Play Wallet: *${playBal.toFixed(2)} ETB*`,
    {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [[{ text: "🚀 ሊንኬን አጋራ (Share)", url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${shareText}` }]]
      }
    }
  ).catch((err) => console.error("INVITE ERROR:", err.message));
}

bot.on('callback_query', async (q) => {
  const chatId = q.message && q.message.chat && q.message.chat.id;
  if (!chatId) return;
  const data = q.data || "";
  bot.answerCallbackQuery(q.id).catch(() => {});

  if (data === "dep_telebirr") {
    return bot.sendMessage(
      chatId,
      `📱 *Telebirr ዲፖዚት — ፈታ ቢንጎ*\n\n` +
      `1️⃣ ቢያንስ *${MIN_DEPOSIT} ETB* ወደዚህ ቁጥር ይላኩ:\n` +
      `   📞 \`${MY_PHONE}\`\n` +
      `   👤 ስም: *${MY_NAME}*\n\n` +
      `2️⃣ ከታች «ገቢ አረጋግጥ» የሚለውን ተጭነው የSMS ID ያስገቡ — ወዲያው ወደ Play Walletዎ ይገባል።`,
      {
        parse_mode: "Markdown",
        reply_markup: { inline_keyboard: [[{ text: "✅ ገቢ አረጋግጥ (Deposit)", web_app: { url: WEB_APP_URL } }]] }
      }
    ).catch(() => {});
  }

  if (data === "with_telebirr" || data === "with_cbe") {
    const bankName = data === "with_cbe" ? "🏦 CBE" : "📱 Telebirr";
    return bot.sendMessage(
      chatId,
      `💸 *${bankName} ወጪ — ፈታ ቢንጎ*\n\n` +
      `• ዝቅተኛ መጠን: *100 ETB*\n` +
      `• ወጪ የሚፈቀደው በእውነተኛ ዲፖዚት (${MIN_DEPOSIT} ETB+) ተጫውተው ሲያሸንፉ ነው።\n\n` +
      `ከታች ባለው ቁልፍ የ${bankName} አካውንትዎን አስገብተው ይላኩ፦`,
      {
        parse_mode: "Markdown",
        reply_markup: { inline_keyboard: [[{ text: `💸 በ${bankName} ላክ (Withdraw)`, web_app: { url: WEB_APP_URL } }]] }
      }
    ).catch(() => {});
  }
});

bot.onText(/\/start(?:\s+(\S+))?/, async (msg, match) => {
  if (match && match[1]) pendingRef[msg.from.id] = match[1];
  try {
    const existing = await getWalletByTg(msg.from.id);
    if (existing && existing.phone) {
      await sendAccountSummary(msg.chat.id, existing);
      return bot.sendMessage(msg.chat.id, "📢 አዳዲስ መረጃዎች እና ቦነሶችን ለማግኘት ቻናላችንን ይቀላቀሉ፦", {
        reply_markup: {
          inline_keyboard: [[{ text: "📢 ፈታ ቢንጎ ቻናል (Join Channel)", url: CHANNEL_URL }]]
        }
      }).catch(() => {});
    }
  } catch (e) {}

  const img = fs.readdirSync('.').find(f => /\.(jpg|jpeg)$/i.test(f)) || "./logo.jpg";
  bot.sendPhoto(msg.chat.id, img, {
    caption:
      `🎱 *እንኳን ወደ ፈታ ቢንጎ (Feta Bingo) በደህና መጡ!*\n\n` +
      `🎁 *10 ETB Welcome Bonus* — ስልክ ቁጥርዎን ሲያጋሩ ወዲያው ወደ Play Wallet (ለ1 ካርቴላ ሙከራ)!\n` +
      `🔥 በ *${CARD_PRICE} ETB* ካርቴላ ተጫውተው *70%* የጨዋታ ሽልማት (ደራሽ) ያሸንፉ!\n` +
      `⚡ *100% አውቶማቲክ Telebirr Deposit* — ቢያንስ *${MIN_DEPOSIT} ETB* በሰከንዶች ይገባል!\n` +
      `💸 *ወጪ (Withdraw)* — ከMain Wallet ብቻ (ከ100 ETB ጀምሮ፣ ቢያንስ 100 ETB ዲፖዚትና ድል ሲኖር)\n` +
      `🎁 ጓደኛ ሲጋብዙ ለእርስዎ *+${INVITE_BONUS} ETB Play Wallet* ቦነስ!\n\n` +
      `👇 *ለመጀመር* ከታች ያለውን ቁልፍ ነክተው ስልክ ቁጥርዎን ያጋሩ፦`,
    parse_mode: "Markdown",
    reply_markup: {
      keyboard: [[{ text: "📱 ስልክ ቁጥሬን ላክ (Register)", request_contact: true }]],
      resize_keyboard: true,
      one_time_keyboard: true
    }
  }).then(() => {
    return bot.sendMessage(msg.chat.id, "📢 አዳዲስ መረጃዎች እና ቦነሶችን ለማግኘት ቻናላችንን ይቀላቀሉ፦", {
      reply_markup: {
        inline_keyboard: [[{ text: "📢 ፈታ ቢንጎ ቻናል (Join Channel)", url: CHANNEL_URL }]]
      }
    }).catch(() => {});
  }).catch((err) => console.error('SEND ERROR:', err.message));
});

bot.onText(/\/play/, (msg) => {
  bot.sendMessage(msg.chat.id, "🎱 ጨዋታውን ለመጀመር ከታች ያለውን ቁልፍ ይጫኑ፦", {
    reply_markup: {
      inline_keyboard: [[{ text: "🎮 ፈታ ቢንጎ ተጫወት", web_app: { url: WEB_APP_URL } }]]
    }
  }).catch((err) => console.error("PLAY ERROR:", err.message));
});
bot.onText(/\/account/, (msg) => sendAccount(msg.chat.id, msg.from.id));
bot.onText(/\/deposit/, (msg) => sendDeposit(msg.chat.id));
bot.onText(/\/withdraw/, (msg) => sendWithdraw(msg.chat.id));
bot.onText(/\/invite/, (msg) => sendInvite(msg.chat.id, msg.from.id));

let broadcastRunning = false;
bot.onText(/\/broadcast(?:\s+([\s\S]+))?/, async (msg, match) => {
  if (String(msg.from.id) !== OWNER_ID) return;
  const text = match && match[1] ? match[1].trim() : "";
  if (!text) {
    return bot.sendMessage(
      msg.chat.id,
      "ℹ️ አጠቃቀም፦\n`/broadcast <የሚላክ መልእክት>`\n\nምሳሌ፦\n`/broadcast 🎱 አሁን የምሽት ጨዋታ ተጀምሯል! በ10 ETB ፈጣን Auto Telebirr Deposit ገብተው ይጫወቱ!`",
      { parse_mode: "Markdown" }
    );
  }
  if (broadcastRunning) {
    return bot.sendMessage(msg.chat.id, "⏳ ሌላ Broadcast አሁን እየተላከ ነው — እስኪያልቅ ትንሽ ይጠብቁ።");
  }
  broadcastRunning = true;
  try {
    await bot.sendMessage(msg.chat.id, "⏳ Broadcast እየተዘጋጀ ነው... የተጠቃሚዎች ዝርዝር እየተሰበሰበ ነው።");
    const ids = new Set();
    let offset = 0;
    const pageSize = 1000;
    while (true) {
      const rows = await sbReq(`wallets?select=user_id,username&limit=${pageSize}&offset=${offset}`).catch(() => []);
      if (!Array.isArray(rows) || rows.length === 0) break;
      for (const r of rows) {
        const uid = String(r.user_id || "").trim();
        const uname = String(r.username || "").trim();
        if (/^\d+$/.test(uid)) ids.add(uid);
        else if (uname.startsWith("tg_") && /^\d+$/.test(uname.slice(3))) ids.add(uname.slice(3));
      }
      if (rows.length < pageSize) break;
      offset += pageSize;
    }

    const targets = Array.from(ids);
    await bot.sendMessage(msg.chat.id, `🚀 ለ *${targets.length}* ተጠቃሚዎች መላክ ተጀምሯል...`, { parse_mode: "Markdown" });

    let sent = 0, failed = 0;
    for (const targetId of targets) {
      try {
        await bot.sendMessage(targetId, text, {
          reply_markup: {
            inline_keyboard: [[{ text: "🎮 አሁን ተጫወት (PLAY)", web_app: { url: WEB_APP_URL } }]]
          }
        });
        sent++;
      } catch (e) {
        failed++;
      }
      await new Promise((resolve) => setTimeout(resolve, 45));
    }

    await bot.sendMessage(
      msg.chat.id,
      `✅ *Broadcast ተጠናቋል!*\n\n` +
      `📨 የተላከ: *${sent}*\n` +
      `⚠️ ያልደረሰ (Block ያደረጉ): *${failed}*`,
      { parse_mode: "Markdown" }
    );
  } catch (err) {
    await bot.sendMessage(msg.chat.id, `❌ Broadcast ስህተት: ${err.message}`);
  } finally {
    broadcastRunning = false;
  }
});

bot.on('message', (msg) => {
  if (!msg || !msg.text) return;
  const t = msg.text.trim();
  if (t.startsWith('/')) return;

  if (t === "👤 ፕሮፋይል") return sendProfile(msg.chat.id, msg.from.id);
  if (t === "💰 ሂሳብ") return sendAccount(msg.chat.id, msg.from.id);
  if (t === "📥 ገቢ (Deposit)") return sendDeposit(msg.chat.id);
  if (t === "📤 ወጪ (Withdraw)") return sendWithdraw(msg.chat.id);
  if (t === "🔗 ጋብዝ & አግኝ") return sendInvite(msg.chat.id, msg.from.id);
  if (t === "🎟️ ፕሮሞ ኮድ") {
    return bot.sendMessage(msg.chat.id, "🎟️ ፕሮሞ ኮድ በቅርቡ ይጀምራል!", { reply_markup: getMainMenu(userLang[msg.chat.id]) });
  }
  if (t === "🌐 ቋንቋ (Language)") {
    const next = userLang[msg.chat.id] === 'en' ? 'am' : 'en';
    userLang[msg.chat.id] = next;
    const label = next === 'en'
      ? "🌐 Language switched to English (Amharic menu kept for consistency). Use the buttons below:"
      : "🌐 ቋንቋ ወደ አማርኛ ተቀይሯል። ከታች ያሉትን ቁልፎች ይጠቀሙ፦";
    return bot.sendMessage(msg.chat.id, label, { reply_markup: getMainMenu(next) });
  }
});

bot.on('contact', async (msg) => {
  try {
    const phone = msg.contact.phone_number;
    const fullName = [msg.contact.first_name, msg.contact.last_name].filter(Boolean).join(" ") || "Player";
    const uid = String(msg.from.id);
    const tgUser = "tg_" + uid;
    const existing = await sbReq(`wallets?or=(user_id.eq.${encodeURIComponent(uid)},username.eq.${encodeURIComponent(tgUser)})&limit=1`);
    let walletRow = null;

    if (Array.isArray(existing) && existing.length > 0) {
      const updated = await sbReq(`wallets?id=eq.${existing[0].id}`, "PATCH", { user_id: uid, phone, full_name: fullName });
      walletRow = (Array.isArray(updated) && updated[0]) ? updated[0] : Object.assign({}, existing[0], { phone, full_name: fullName });
    } else {
      const refId = pendingRef[msg.from.id] ? String(pendingRef[msg.from.id]).trim() : "";
      const newPayload = {
        user_id: uid,
        username: tgUser,
        phone,
        full_name: fullName,
        balance: 0,
        play_balance: 10,
        total_deposited: 0,
        total_won: 0
      };
      if (refId && refId !== uid) newPayload.referred_by = refId;

      const created = await sbReq("wallets", "POST", newPayload);
      walletRow = (Array.isArray(created) && created[0]) ? created[0] : newPayload;

      // Inviter-only Play Wallet bonus (+10 ETB), strictly once per invited userId
      if (refId && refId !== uid) {
        const bonusDetail = `Invite Bonus (${uid})`;
        const dup = await sbReq(`transactions?detail=eq.${encodeURIComponent(bonusDetail)}&limit=1`).catch(() => []);
        if (!Array.isArray(dup) || dup.length === 0) {
          const rw = await sbReq(`wallets?or=(user_id.eq.${encodeURIComponent(refId)},username.eq.tg_${encodeURIComponent(refId)})&limit=1`);
          if (Array.isArray(rw) && rw[0]) {
            const newPlay = Number((Number(rw[0].play_balance || 0) + INVITE_BONUS).toFixed(2));
            await sbReq(`wallets?id=eq.${rw[0].id}`, "PATCH", { play_balance: newPlay });
            await sbReq("transactions", "POST", {
              wallet_id: rw[0].id,
              tx_type: "bonus",
              amount: INVITE_BONUS,
              detail: bonusDetail
            }).catch(() => {});
            bot.sendMessage(refId, `🔗 ${fullName} በግብዣ ሊንክዎ ስለተመዘገበ ${INVITE_BONUS} ETB ቦነስ ወደ Play Wallet ገብቶልዎታል!`).catch(() => {});
          }
        }
        delete pendingRef[msg.from.id];
      }
    }

    await bot.sendMessage(msg.chat.id, `✅ እንኳን ደህና መጡ ${fullName}!\nስልክ ቁጥርዎ (${phone}) ተመዝግቧል።`);
    await sendAccountSummary(msg.chat.id, walletRow);
  } catch (err) {
    console.error('CONTACT ERROR:', err.message);
  }
});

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
    if (game.tick % 4 === 1) {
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
  if (req.method === "GET" && req.url === "/get-deposit-bonus") {
    const eat = getEatNow();
    const activeNow = calcDepositBonus(Number(depositBonusCfg.minAmount || 10)).bonus > 0;
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, cfg: depositBonusCfg, activeNow, eatTime: eat.toISOString().slice(11, 16) }));
  }
  if (req.method === "POST" && req.url === "/set-deposit-bonus") {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", () => {
      try {
        const d = JSON.parse(raw || "{}");
        res.writeHead(200, { "Content-Type": "application/json" });
        if (String(d.pin) !== "4521") return res.end(JSON.stringify({ ok: false, reason: "Invalid PIN" }));
        depositBonusCfg = {
          enabled: !!d.enabled,
          pct: Math.max(0, Math.min(200, Number(d.pct || 0))),
          minAmount: Math.max(10, Number(d.minAmount || 10)),
          day: (d.day === undefined || d.day === "all" || d.day === "") ? "all" : String(d.day),
          startTime: String(d.startTime || "00:00").slice(0, 5),
          endTime: String(d.endTime || "23:59").slice(0, 5)
        };
        const activeNow = calcDepositBonus(Number(depositBonusCfg.minAmount || 10)).bonus > 0;
        return res.end(JSON.stringify({ ok: true, cfg: depositBonusCfg, activeNow }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ok: false }));
      }
    });
    return;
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
  const reqUrl = new URL(req.url, "http://localhost");

  if (req.method === "POST" && reqUrl.pathname === "/telebirr-sms-webhook") {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", async () => {
      res.setHeader("Content-Type", "application/json");
      try {
        let d = {};
        try { d = JSON.parse(raw || "{}"); } catch (_) { d = { sms: raw }; }
        const secret = String(reqUrl.searchParams.get("secret") || req.headers["x-sms-secret"] || d.secret || "").trim();
        if (secret !== SMS_SECRET) {
          res.writeHead(403);
          return res.end(JSON.stringify({ ok: false, reason: "Invalid secret" }));
        }

        const smsText = String(d.sms || d.message || d.text || d.body || raw || "").trim();
        if (!smsText) {
          res.writeHead(200);
          return res.end(JSON.stringify({ ok: false, reason: "Empty SMS" }));
        }

        const isCredit = /received|credited|ተቀብለዋል|ገብቷል|\/receipt\//i.test(smsText);
        if (!isCredit) {
          res.writeHead(200);
          return res.end(JSON.stringify({ ok: true, ignored: true, reason: "Not a credit SMS" }));
        }

        const cleanRef = extractTelebirrRef(smsText);
        const amount = extractTelebirrAmount(smsText);
        if (!cleanRef || !amount || amount < MIN_DEPOSIT) {
          res.writeHead(200);
          return res.end(JSON.stringify({ ok: false, reason: "Ref or valid amount not found", tx_ref: cleanRef, amount }));
        }

        const approved = await sbReq(`deposit_requests?tx_ref=eq.${encodeURIComponent(cleanRef)}&status=eq.approved&limit=1`);
        if (Array.isArray(approved) && approved.length > 0) {
          res.writeHead(200);
          return res.end(JSON.stringify({ ok: true, ignored: true, reason: "Already approved", tx_ref: cleanRef }));
        }

        // Case 1: Player submitted deposit ID first -> auto-approve pending request immediately
        const pendingRows = await sbReq(`deposit_requests?tx_ref=eq.${encodeURIComponent(cleanRef)}&status=eq.pending&limit=1`);
        if (Array.isArray(pendingRows) && pendingRows.length > 0) {
          const p = pendingRows[0];
          const uname = String(p.username || "");
          const uid = uname.startsWith("tg_") ? uname.slice(3) : "";
          await creditDepositToWallet({
            uid,
            uname,
            amount,
            cleanRef,
            detailPrefix: "Auto Telebirr SMS",
            existingReqId: p.id
          });
          if (uid) {
            bot.sendMessage(uid, `✅ ዲፖዚትዎ (${amount} ETB • ${cleanRef}) በአውቶማቲክ ተረጋግጦ ወደ Play Walletዎ ገብቷል! መልካም ጨዋታ 🎮`).catch(() => {});
          }
          res.writeHead(200);
          return res.end(JSON.stringify({ ok: true, action: "auto_approved", tx_ref: cleanRef, amount }));
        }

        // Case 2: SMS arrived first -> store as received for instant match in /verify-telebirr
        const existingRec = await sbReq(`deposit_requests?tx_ref=eq.${encodeURIComponent(cleanRef)}&status=eq.received&limit=1`);
        if (!Array.isArray(existingRec) || existingRec.length === 0) {
          await sbReq("deposit_requests", "POST", {
            username: "sms_received",
            method: "Telebirr",
            amount,
            tx_ref: cleanRef,
            status: "received"
          });
        }
        res.writeHead(200);
        return res.end(JSON.stringify({ ok: true, action: "stored_received", tx_ref: cleanRef, amount }));
      } catch (e) {
        res.writeHead(200);
        return res.end(JSON.stringify({ ok: false, reason: e.message }));
      }
    });
    return;
  }

  if (req.method === "POST" && reqUrl.pathname === "/verify-telebirr") {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", async () => {
      res.setHeader("Content-Type", "application/json");
      try {
        const d = JSON.parse(raw || "{}");
        const rawRef = String(d.tx_ref || d.sms || "").trim();
        const cleanRef = extractTelebirrRef(rawRef);
        if (!cleanRef) return res.end(JSON.stringify({ ok: false, reason: "ትክክለኛ SMS ID አልተገኘም" }));

        const used = await sbReq(`deposit_requests?tx_ref=eq.${encodeURIComponent(cleanRef)}&status=eq.approved&limit=1`);
        if (Array.isArray(used) && used.length > 0) {
          return res.end(JSON.stringify({ ok: false, reason: "ይህ ID (" + cleanRef + ") ቀድሞውኑ ጥቅም ላይ ውሏል!" }));
        }

        const uid = String(d.user_id || ""), uname = String(d.username || "");

        // Step 1: Check SMS webhook received deposits first (instant 100% automatic match)
        const rec = await sbReq(`deposit_requests?tx_ref=eq.${encodeURIComponent(cleanRef)}&status=eq.received&limit=1`);
        if (Array.isArray(rec) && rec.length > 0) {
          const amount = Number(rec[0].amount || 0);
          if (!amount || amount < MIN_DEPOSIT) {
            return res.end(JSON.stringify({ ok: false, reason: `ቢያንስ ${MIN_DEPOSIT} ETB ያስገቡ!` }));
          }
          await creditDepositToWallet({
            uid,
            uname,
            amount,
            cleanRef,
            detailPrefix: "Auto Telebirr SMS",
            existingReqId: rec[0].id
          });
          res.writeHead(200);
          return res.end(JSON.stringify({ ok: true, amount, source: "sms_webhook" }));
        }

        // Step 2: Fallback to EthioTelecom receipt fetch
        const r = await fetch(`https://transactioninfo.ethiotelecom.et/receipt/${cleanRef}`, { headers: { "User-Agent": "Mozilla/5.0" } });
        const html = await r.text();
        const hasReceiver = html.includes(MY_PHONE) || html.includes("251945212390") || /2519\*+2390|09\*+2390/i.test(html) || /yibrah/i.test(html);
        const amtMatch =
          html.match(/Settled Amount[\s\S]{0,160}?([0-9,]+(?:\.[0-9]+)?)\s*(?:Birr|ETB)/i) ||
          html.match(/Total Paid Amount[\s\S]{0,160}?([0-9,]+(?:\.[0-9]+)?)\s*(?:Birr|ETB)/i) ||
          html.match(/Amount[\s\S]{0,120}?([0-9,]+(?:\.[0-9]+)?)\s*(?:Birr|ETB)/i) ||
          html.match(/([0-9,]+(?:\.[0-9]+)?)\s*(?:Birr|ETB)/i);
        if (!hasReceiver) return res.end(JSON.stringify({ ok: false, reason: "የተቀባዩ ስም/ስልክ (Yibrah / 0945212390) በደረሰኙ (" + cleanRef + ") ላይ አልተገኘም።" }));
        if (!amtMatch) return res.end(JSON.stringify({ ok: false, reason: "የገንዘቡ መጠን በደረሰኙ (" + cleanRef + ") ላይ አልተነበበም።" }));
        const amount = parseFloat(String(amtMatch[1]).replace(/,/g, ""));
        if (!amount || amount < MIN_DEPOSIT) {
          return res.end(JSON.stringify({ ok: false, reason: `ቢያንስ ${MIN_DEPOSIT} ETB ያስገቡ!` }));
        }
        await creditDepositToWallet({
          uid,
          uname,
          amount,
          cleanRef,
          detailPrefix: "Auto Telebirr",
          existingReqId: null
        });

        res.writeHead(200);
        res.end(JSON.stringify({ ok: true, amount, source: "ethiotelecom" }));
      } catch (e) {
        res.writeHead(200);
        res.end(JSON.stringify({ ok: false, reason: e.message }));
      }
    });
  } else {
    res.writeHead(200); res.end("Feta Bingo Server OK");
  }
}).listen(process.env.PORT || 3000);
