"""Отправить отчёт тебе в Telegram (из любого скрипта, cron, CI).

  python send_report.py "Текст отчёта"
  python send_report.py -f report.txt          # текст из файла
  python send_report.py -d report.pdf          # отправить файл-документом
  echo "текст" | python send_report.py
"""
import argparse
import os
import sys

import requests
from dotenv import load_dotenv

load_dotenv()
token, chat = os.environ["TELEGRAM_BOT_TOKEN"], os.environ["OWNER_CHAT_ID"]
api = f"https://api.telegram.org/bot{token}"

p = argparse.ArgumentParser()
p.add_argument("text", nargs="?")
p.add_argument("-f", "--file", help="прочитать текст из файла")
p.add_argument("-d", "--document", help="отправить файл как документ")
a = p.parse_args()

if a.document:
    with open(a.document, "rb") as fh:
        r = requests.post(f"{api}/sendDocument", data={"chat_id": chat, "caption": a.text or ""}, files={"document": fh})
else:
    text = a.text or (open(a.file, encoding="utf-8").read() if a.file else sys.stdin.read())
    for i in range(0, len(text), 4000):
        r = requests.post(f"{api}/sendMessage", data={"chat_id": chat, "text": text[i:i + 4000]})
        r.raise_for_status()
r.raise_for_status()
print("Отправлено")
