
const http = require('https');
const TelegramBot = require('node-telegram-bot-api');

hettp.creatServer((req, res) => {
     res writeHead(200);
     res.end('Bot is running');
}).Listen(process.env.PORT || 3000);

const token = process.env.BOT_TOKEN;
const bot = new TelegramBot(token, { polling: true });

bot.onText(/\/start/, (msg) => {
    const chatId = msg.chat.Id;
    const welcomeText = "welcome to adey feta Bingo!\n\nChoose an option below:";

  bot.sendMessage(chatId, welcomeText, { 
      reply_markup: {
          inline_keyboard: [
              [{ text: "play bingo", web_app: { url: "https://adeybb.github.io/my-feta-/" } }],
              [
                { text: "deposite", callback_data: "deposit" },
                { text: "withdraw", callback: "withdraw" }
              ]
                [{ text: "Balance", callback_data: "balance" }]
             ]
      }
  }); 
});
                
              
