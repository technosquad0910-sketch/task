"""Telegram AI-бот: общение с Claude + приём отчётов.

Запуск: python bot.py
Настройки — в .env (см. .env.example).
"""
import logging
import os

import anthropic
from dotenv import load_dotenv
from telegram import Update
from telegram.constants import ChatAction
from telegram.ext import (Application, CommandHandler, ContextTypes,
                          MessageHandler, filters)

load_dotenv()
TG_TOKEN = os.environ["TELEGRAM_BOT_TOKEN"]
OWNER_ID = int(os.environ["OWNER_CHAT_ID"])  # только ты можешь писать боту
MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-5-5")
SYSTEM = os.getenv("SYSTEM_PROMPT", "Ты дружелюбный личный ассистент. Отвечай кратко и по делу, на языке пользователя.")
MAX_HISTORY = 30  # сообщений в памяти

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
claude = anthropic.AsyncAnthropic()  # ключ из ANTHROPIC_API_KEY
history: list[dict] = []


def owner_only(update: Update) -> bool:
    return update.effective_chat is not None and update.effective_chat.id == OWNER_ID


async def reply_long(update: Update, text: str):
    for i in range(0, len(text), 4000):  # лимит Telegram 4096
        await update.message.reply_text(text[i:i + 4000])


async def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if not owner_only(update):
        await update.message.reply_text(f"Это приватный бот. Твой chat id: {update.effective_chat.id}")
        return
    await update.message.reply_text("Привет! Пиши мне что угодно. /reset — очистить память диалога.")


async def reset(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if owner_only(update):
        history.clear()
        await update.message.reply_text("Память очищена.")


async def chat(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    if not owner_only(update):
        return
    history.append({"role": "user", "content": update.message.text})
    del history[:-MAX_HISTORY]
    while history and history[0]["role"] != "user":
        history.pop(0)
    await ctx.bot.send_chat_action(update.effective_chat.id, ChatAction.TYPING)
    try:
        resp = await claude.messages.create(model=MODEL, max_tokens=2000, system=SYSTEM, messages=history)
        answer = "".join(b.text for b in resp.content if b.type == "text") or "(пустой ответ)"
    except Exception as e:
        logging.exception("Claude error")
        history.pop()
        answer = f"Ошибка: {e}"
    else:
        history.append({"role": "assistant", "content": answer})
    await reply_long(update, answer)


def main():
    app = Application.builder().token(TG_TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("reset", reset))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, chat))
    app.run_polling()


if __name__ == "__main__":
    main()
