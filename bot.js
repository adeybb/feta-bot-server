
const http = require('http');
const TelegramBot = require('node-telegram-bot-api');

http.createServer((req, res) => {
     res. writeHead(200);
     res.end('Bot is running');
}).listen(process.env.PORT || 3000);

const token = process.env.BOT_TOKEN;
const bot =new TelegramBot(token, {
   polling: true,
   request: { agentOptions: { family: 4 } }
});

bot.onText(/\/start/, (msg) => {
    const chatid = msg.chat.id;
    const welcomeText = "welcome to adey feta Bingo!\n\nChoose an option below:";

  bot.sendMessage(chatId, welcomeText, { 
      reply_markup: {
          inline_keyboard: [
              [{ text: "play Bingo", web_app: { url: "https://adeybb.github.io/my-feta-/" } }],
              [
                { text: "deposite", callback_data: "deposit" },
                { text: "withdraw", callback_data: "withdraw" }
              ]
                [{ text: "Balance", callback_data: "balance" }]
             ]
      }
  }); 
});
                
              
