javascript
const https = require('https');
const TelegramBot = require('node-telegram-bot-api');

https.createserver((req, res) => { 
  const bot = new TelegramBot(token, { polling: true });

bot.onText(/\/start/. (msg) => {
    const chatId = msg.chat,id
    const welcomText ="welcome to adey feta bingo!\n\nchoose an option below :;

    bot.sendMessage(chatId, welcomeText, {
        replay-markup: {
             inline_keyboard: [
                [{ text: "play bingo", web_app: { url: "https://github,io" 
                [
                { text: "Deposit", callback_data: "deposite" },
                { text:"withdraw", callback_data: "withdraw" }
              ],
              [{ text: "Balance", callback_data: "balance" }]


