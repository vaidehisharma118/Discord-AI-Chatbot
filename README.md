# Discord AI Chatbot

A Discord bot that responds to messages and slash commands using OpenAI's API,
with short-term per-channel conversation memory and basic rate limiting.

## Features

- **Mention-based chat**: @mention the bot in any channel to ask it something.
- **`/ask` slash command**: ask a question without mentioning the bot.
- **`/reset` slash command**: clear the bot's memory of the current channel.
- **Per-channel conversation memory**: the bot remembers the last few
  exchanges per channel (in-memory, no database) so follow-up questions
  keep context.
- **Rate limiting**: a 5-second cooldown per user prevents API quota abuse.
  

## Architecture notes

- Conversation history is stored in-memory (`Map<channelId, messages[]>`),
  capped at the last 10 turns per channel. This resets on bot restart —
  a natural extension would be persisting it to Redis or a database.
- Rate limiting is a simple per-user timestamp check. A production version
  would use a proper token-bucket or sliding-window limiter.
- The bot only responds to direct @mentions or the `/ask` command, not
  every message in the channel, to avoid noise and unnecessary API calls.
