require("dotenv").config();
const TelegramBot = require("node-telegram-bot-api");
const express = require("express");

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const AQICN_API_TOKEN = process.env.AQICN_API_TOKEN;

console.log("BOT_TOKEN:", !!BOT_TOKEN);
console.log("AQICN_API_TOKEN:", !!AQICN_API_TOKEN);

const bot = new TelegramBot(BOT_TOKEN, { polling: false });

let lastAQI = null;
let lastStatus = null;
let isFirstRun = true;

function buildMessage(aqi, city, status, text) {
  return `<b>${text}</b>\n` +
         `Місто: <b>${city}</b>\n` +
         `AQI: <b>${aqi}</b>\n` +
         `Статус: <b>${status}</b>\n\n` +
         `✅ <a href="https://t.me/huyova_bila_tserkva">Хуйова Біла Церква</a>`;
}

function getAQIStatus(aqi) {
  if (aqi <= 50) return "Добре";
  if (aqi <= 100) return "Помірно";
  if (aqi <= 150) return "Нездорово для чутливих";
  if (aqi <= 200) return "Нездорово";
  if (aqi <= 300) return "Дуже нездорово";
  return "Небезпечно";
}

async function sendMessage(msg) {
  try {
    await bot.sendMessage(CHAT_ID, msg, {
      parse_mode: "HTML",
      disable_web_page_preview: true
    });
  } catch (error) {
    console.error("Помилка надсилання повідомлення:", error.message);
  }
}

async function checkAirQuality() {
  try {
const stationId = 252979;
const url = `https://api.waqi.info/feed/A${stationId}/?token=${AQICN_API_TOKEN}`;

    const res = await fetch(url);
    const data = await res.json();

    if (data.status !== "ok") {
      console.error("Помилка AQICN API:", data.data);
      return;
    }

    const aqi = data.data.aqi;
    const cityName = data.data.city.name;
    const status = getAQIStatus(aqi);

    if (isFirstRun) {
      isFirstRun = false;
      lastAQI = aqi;
      lastStatus = status;
      console.log("Бот запущено. AQI:", aqi, "| Статус:", status);
      return;
    }

    // Надсилати повідомлення при зміні AQI ≥20 або зміни статусу
    if (Math.abs(aqi - lastAQI) >= 20 || status !== lastStatus) {
      let text = (status !== lastStatus) ? "⚠️ Зміна якості повітря!" : "ℹ️ Стабілізація";
      await sendMessage(buildMessage(aqi, cityName, status, text));
      lastAQI = aqi;
      lastStatus = status;
    }

    console.log(`AQI ${cityName}: ${aqi} (${status})`);

  } catch (err) {
    console.error("Помилка при запиті AQICN API:", err.message);
  }
}

// Перевірка кожні 30 секунд
checkAirQuality();
setInterval(checkAirQuality, 30000);

// Express сервер
const app = express();
app.get("/", (req, res) => res.send("Бот працює 🚀"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Сервер запущено на порту ${PORT}`));
