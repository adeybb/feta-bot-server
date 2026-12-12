const TelegramBot = require('node-telegram-bot-api');
const bot = new TelegramBot(process.env.BOT_TOKEN, {
  polling: true,
  request: { agentOptions: { family: 4 } }
});

bot.on('polling_error', (err) => console.error('POLLING ERROR:', err.message));

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, "🎲 ወደ ፈታ ቢንጎ እንኳን ደህና መጡ!", {
    reply_markup: {
      inline_keyboard: [[{ text: "🎱 ጨዋታ ክፈት", web_app: { url: "https://adeybb.github.io/my-feta-/" } }]]
    }
  }).catch((err) => console.error('SEND ERROR:', err.message));
});
const http = require('http');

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

http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  if (req.method === "POST" && req.url === "/verify-telebirr") {
    let raw = "";
    req.on("data", c => raw += c);
    req.on("end", async () => {
      try {
        const { username, tx_ref } = JSON.parse(raw);
        const cleanRef = String(tx_ref || "").trim().replace(/[^A-Za-z0-9]/g, "");
        if (!cleanRef) return res.end(JSON.stringify({ ok: false, reason: "Invalid ID" }));

        // 1. ከዚህ በፊት ጥቅም ላይ ያልዋለ መሆኑን አረጋግጥ
        const used = await sbReq(`deposit_requests?tx_ref=eq.${cleanRef}&status=eq.approved`);
        if (Array.isArray(used) && used.length > 0) {
          return res.end(JSON.stringify({ ok: false, reason: "ይህ ID ቀድሞውኑ ጥቅም ላይ ውሏል!" }));
        }

        // 2. የEthio Telecom ሪሲት ገጽን አንብብ
        const r = await fetch(`https://transactioninfo.ethiotelecom.et/receipt/${cleanRef}`);
        const html = await r.text();
        const hasPhone = html.includes(MY_PHONE) || html.includes("251945212390");
        const amtMatch = html.match(/Settled Amount[\s\S]{0,120}?([0-9]+(?:\.[0-9]+)?)\s*Birr/i)
                      || html.match(/([0-9]+(?:\.[0-9]+)?)\s*ETB/i);

        if (!hasPhone || !amtMatch) {
          return res.end(JSON.stringify({ ok: false, reason: "ሪሲቱ አልተገኘም — ወደ Admin ይላካል።" }));
        }

        const amount = parseFloat(amtMatch[1]);
        let wallets = await sbReq(`wallets?username=eq.${encodeURIComponent(username)}`);
        let w = wallets[0];
        if (!w) {
          const created = await sbReq("wallets", "POST", { username, balance: 0, total_deposited: 0, total_withdrawn: 0 });
          w = created[0];
        }

        await sbReq(`wallets?id=eq.${w.id}`, "PATCH", {
          balance: Number(w.balance) + amount,
          total_deposited: Number(w.total_deposited) + amount
        });
        await sbReq("transactions", "POST", { wallet_id: w.id, tx_type: "deposit", amount, detail: `Auto Telebirr (${cleanRef})` });
        await sbReq("deposit_requests", "POST", { username, method: "Telebirr", amount, tx_ref: cleanRef, status: "approved" });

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
