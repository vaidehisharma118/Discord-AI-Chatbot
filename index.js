import "dotenv/config";
import { Client, GatewayIntentBits } from "discord.js";
import OpenAI from "openai";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ---- In-memory conversation store ----
// Keyed by channel ID -> array of { role, content } messages.
// This gives the bot short-term memory per channel without a database.
const MAX_HISTORY = 10; // number of turns to remember per channel
const conversationHistory = new Map();

function getHistory(channelId) {
  if (!conversationHistory.has(channelId)) {
    conversationHistory.set(channelId, []);
  }
  return conversationHistory.get(channelId);
}

function pushToHistory(channelId, role, content) {
  const history = getHistory(channelId);
  history.push({ role, content });
  // Trim oldest messages once we exceed the cap
  if (history.length > MAX_HISTORY * 2) {
    history.splice(0, history.length - MAX_HISTORY * 2);
  }
}

// ---- Simple per-user rate limiting ----
// Prevents one user from spamming the OpenAI API and burning through quota.
const COOLDOWN_MS = 5000;
const lastRequestAt = new Map();

function isRateLimited(userId) {
  const now = Date.now();
  const last = lastRequestAt.get(userId) ?? 0;
  if (now - last < COOLDOWN_MS) return true;
  lastRequestAt.set(userId, now);
  return false;
}

async function getAIResponse(channelId, userMessage) {
  pushToHistory(channelId, "user", userMessage);

  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You are a helpful, concise assistant answering questions inside a Discord server. Keep replies under 150 words unless asked for more detail.",
      },
      ...getHistory(channelId),
    ],
    max_tokens: 400,
  });

  const reply = completion.choices[0].message.content;
  pushToHistory(channelId, "assistant", reply);
  return reply;
}

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);
});

// ---- Message-based interaction ----
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (!message.mentions.has(client.user)) return; // only respond when @mentioned

  const userMessage = message.content
    .replace(`<@${client.user.id}>`, "")
    .trim();

  if (!userMessage) {
    return message.reply("Ask me something! e.g. `@bot what is a hash map?`");
  }

  if (isRateLimited(message.author.id)) {
    return message.reply(
      "Slow down a bit — you can ask again in a few seconds."
    );
  }

  try {
    await message.channel.sendTyping();
    const reply = await getAIResponse(message.channel.id, userMessage);
    await message.reply(reply);
  } catch (error) {
    console.error("OpenAI error:", error);
    await message.reply(
      "Something went wrong reaching the AI. Try again in a moment."
    );
  }
});

// ---- Slash command interaction ----
client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "ask") {
    const prompt = interaction.options.getString("prompt");

    if (isRateLimited(interaction.user.id)) {
      return interaction.reply({
        content: "Slow down a bit — try again in a few seconds.",
        ephemeral: true,
      });
    }

    await interaction.deferReply();
    try {
      const reply = await getAIResponse(interaction.channelId, prompt);
      await interaction.editReply(reply);
    } catch (error) {
      console.error("OpenAI error:", error);
      await interaction.editReply(
        "Something went wrong reaching the AI. Try again in a moment."
      );
    }
  }

  if (interaction.commandName === "reset") {
    conversationHistory.delete(interaction.channelId);
    await interaction.reply({
      content: "Conversation memory cleared for this channel.",
      ephemeral: true,
    });
  }
});

client.login(process.env.DISCORD_TOKEN);
