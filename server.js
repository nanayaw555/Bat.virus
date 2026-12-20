import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import TelegramBot from "node-telegram-bot-api";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_TOKEN = process.env.BOT_TOKEN?.trim();
const PORT = Number.parseInt(process.env.PORT || "3000", 10);

if (!BOT_TOKEN) {
 console.error("Missing BOT_TOKEN in environment variables.");
 process.exit(1);
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
 console.error("PORT must be a valid TCP port.");
 process.exit(1);
}

const app = express();

let bot = null;
let botIdentity = null;
let startingBot = null;
let lastError = null;
let connectedAt = null;

app.disable("x-powered-by");

app.use(
 helmet({
 contentSecurityPolicy: {
 directives: {
 defaultSrc: ["'self'"],
 scriptSrc: ["'self'", "'unsafe-inline'"],
 styleSrc: ["'self'", "'unsafe-inline'"],
 imgSrc: ["'self'", "data:"],
 connectSrc: ["'self'"],
 fontSrc: ["'self'", "data:"],
 objectSrc: ["'none'"],
 baseUri: ["'self'"],
 formAction: ["'self'"],
 frameAncestors: ["'none'"]
 }
 }
 })
);

app.use(express.json({ limit: "8kb" }));

function registerBotHandlers(activeBot) {
 activeBot.onText(/^\/start(?:\s|$)/, async (message) => {
 await activeBot.sendMessage(
 message.chat.id,
 "❤️ Love Hacker Bot is online.\n\n" +
 "Available commands:\n" +
 "/start - Display this message\n" +
 "/status - Check the bot connection\n\n" +
 "Send me a message and I will echo it back."
 );
 });

 activeBot.onText(/^\/status(?:\s|$)/, async (message) => {
 await activeBot.sendMessage(
 message.chat.id,
 "🟢 SYSTEM ONLINE\n" +
 "❤️ Love protocol: ACTIVE\n" +
 "🔐 Telegram connection: SECURE\n" +
 "💻 Terminal: READY"
 );
 });

 activeBot.on("message", async (message) => {
 if (!message.text || message.text.startsWith("/")) return;

 await activeBot.sendMessage(
 message.chat.id,
 `❤️ Message received by Love Hacker:\n\n${message.text}`
 );
 });

 activeBot.on("polling_error", (error) => {
 lastError = error.message;
 console.error("Telegram polling error:", error.message);
 });

 activeBot.on("error", (error) => {
 lastError = error.message;
 console.error("Telegram bot error:", error.message);
 });
}

async function startBot() {
 if (bot) return bot;
 if (startingBot) return startingBot;

 startingBot = (async () => {
 const candidate = new TelegramBot(BOT_TOKEN, {
 polling: false
 });

 try {
 const identity = await candidate.getMe();

 await candidate.startPolling({
 restart: true
 });

 registerBotHandlers(candidate);

 bot = candidate;
 botIdentity = {
 id: identity.id,
 name: identity.first_name,
 username: identity.username || null,
 canJoinGroups: identity.can_join_groups,
 canReadAllGroupMessages: identity.can_read_all_group_messages,
 supportsInlineQueries: identity.supports_inline_queries
 };

 connectedAt = new Date().toISOString();
 lastError = null;

 console.log(
 `Telegram bot connected: @${identity.username || identity.first_name}`
 );

 return candidate;
 } catch (error) {
 lastError = error.message;
 botIdentity = null;
 connectedAt = null;

 try {
 await candidate.stopPolling();
 } catch {
 // The candidate was never fully started.
 }

 throw error;
 } finally {
 startingBot = null;
 }
 })();

 return startingBot;
}

async function stopBot() {
 if (startingBot) {
 try {
 await startingBot;
 } catch {
 // Activation failure is already recorded.
 }
 }

 if (!bot) return;

 const activeBot = bot;

 bot = null;
 botIdentity = null;
 connectedAt = null;

 await activeBot.stopPolling();
 console.log("Telegram bot disconnected.");
}

app.get("/api/status", (_request, response) => {
 const online = Boolean(bot && botIdentity);

 response.set("Cache-Control", "no-store");
 response.json({
 ok: true,
 online,
 status: online ? "ONLINE": "OFFLINE",
 platform: "Telegram",
 connection: online ? "SECURE_POLLING": "DISCONNECTED",
 connectedAt,
 bot: online ? botIdentity: null,
 error: online ? null: lastError
 });
});

app.use(
 express.static(path.join(__dirname, "public"), {
 index: false
 })
);

app.get("/", (_request, response) => {
 response.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use("/api", (_request, response) => {
 response.status(404).json({
 ok: false,
 message: "API route not found."
 });
});

app.use((error, _request, response, _next) => {
 console.error("Server error:", error);

 response.status(500).json({
 ok: false,
 message: "Internal server error."
 });
});

const server = app.listen(PORT, async () => {
 console.log(`Love Hacker dashboard running on port ${PORT}.`);

 try {
 await startBot();
 } catch (error) {
 console.error("Initial Telegram connection failed:", error.message);
 }
});

async function shutdown(signal) {
 console.log(`${signal} received. Shutting down...`);

 server.close(async () => {
 try {
 await stopBot();
 } finally {
 process.exit(0);
 }
 });

 setTimeout(() => process.exit(1), 10000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));