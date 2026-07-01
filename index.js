import "dotenv/config";
import { Bot, GrammyError, HttpError } from "grammy";
import express from "express";

// --- Env validation ---
const required = ["BOT_TOKEN", "CHAT_ID", "AQICN_API_TOKEN"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing env: ${key}`);
}

const BOT_TOKEN = process.env.BOT_TOKEN;
const CHAT_ID = process.env.CHAT_ID;
const AQICN_API_TOKEN = process.env.AQICN_API_TOKEN;
const STATIONS = [252979, 252856];
const CHECK_INTERVAL = 30_000;

// --- Bot ---
const bot = new Bot(BOT_TOKEN);

// Track state per station: "ok" | "alarm"
const stationState = {};

const ALARM_ON = 100;
const ALARM_OFF = 70;

// --- Helpers ---
function aqiLabel(aqi) {
  if (aqi <= 50) return "Добре";
  if (aqi <= 100) return "Помірно";
  if (aqi <= 150) return "Нездорово для чутливих";
  if (aqi <= 200) return "Нездорово";
  if (aqi <= 300) return "Дуже нездорово";
  return "Небезпечно";
}

function cleanCityName(name) {
  if (name?.includes("Street") || name?.includes("Station")) return "Біла Церква";
  return name ?? "Біла Церква";
}

async function notify(msg) {
  try {
    await bot.api.sendMessage(CHAT_ID, msg, {
      parse_mode: "HTML",
      disable_web_page_preview: true,
    });
  } catch (err) {
    if (err instanceof GrammyError || err instanceof HttpError) {
      console.error("Telegram error:", err.message);
    } else {
      throw err;
    }
  }
}

// --- Fetch one station ---
async function fetchStation(id) {
  const url = `https://api.waqi.info/feed/A${id}/?token=${AQICN_API_TOKEN}`;
  const res = await fetch(url);
  const data = await res.json();

  if (data.status !== "ok") {
    console.error(`Station ${id}: API error — ${data.data}`);
    return null;
  }

  return {
    id,
    aqi: data.data.aqi,
    city: data.data?.city?.name,
  };
}

// --- Main check ---
async function checkAllStations() {
  const results = await Promise.all(STATIONS.map((id) => fetchStation(id)));

  let maxAlarm = null;
  let minOk = null;

  for (const station of results) {
    if (!station || station.aqi === "-" || station.aqi == null) continue;

    const aqi = Number(station.aqi);
    const status = aqiLabel(aqi);
    const currentState = stationState[station.id] ?? "ok";

    console.log(`Station ${station.id}: AQI ${aqi} (${status})`);

    let newState = currentState;
    if (aqi >= ALARM_ON) newState = "alarm";
    else if (aqi <= ALARM_OFF) newState = "ok";

    if (newState !== currentState) {
      stationState[station.id] = newState;

      if (newState === "alarm") {
        if (!maxAlarm || aqi > maxAlarm.aqi) maxAlarm = { aqi, status };
      } else {
        if (!minOk || aqi < minOk.aqi) minOk = { aqi, status };
      }
    }
  }

  if (maxAlarm) {
    await notify([
      "⚠️ <b>Не відчиняйте вікна!</b>",
      "Біла Церква — повітря сильно погіршилось!",
      "",
      `📊 <b>AQI:</b> <code>${maxAlarm.aqi}</code>`,
      `🔴 <b>Стан:</b> ${maxAlarm.status}`,
      "",
      `<a href="https://t.me/huyova_bila_tserkva">✅ Хуйова Біла Церква</a> | <a href="https://t.me/xy_dmin">Прислати новину</a>`,
    ].join("\n"));
  }

  if (minOk) {
    await notify([
      "✅ <b>Повітря очищене — можна відкривати вікна</b>",
      "Індекс забруднення знизився до безпечного рівня.",
      "",
      `🟢 <b>AQI:</b> <code>${minOk.aqi}</code>`,
      `🟢 <b>Стан:</b> ${minOk.status}`,
      "",
      `👉 <b><a href="https://t.me/huyova_bila_tserkva">Хуйова Біла Церква</a></b>`,
    ].join("\n"));
  }
}

// --- Periodic check ---
setInterval(checkAllStations, CHECK_INTERVAL);
await checkAllStations();

// --- Express health endpoint ---
const app = express();
app.get("/", (_, res) => res.send("Bot is running"));

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, () => console.log(`Server: port ${PORT}`));

process.on("SIGINT", () => {
  console.log("Shutting down...");
  bot.stop();
  process.exit(0);
});

