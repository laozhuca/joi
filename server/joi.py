"""Joi's reply server: short, spoken-style replies from DeepSeek V4 Flash,
in the voice of Joi, a warm and witty companion.

Copied from Navigator's reply server (laozhuca/navigator), with Joi's voice,
its own key and limits, and a short conversation history.

The page is public, so the OpenRouter key lives here, never in the page. Only
the site's origin is answered, each visitor may send a few messages a minute
and a day, and the whole server stops answering after a daily total. Counts
are kept in memory: run a single instance (deploy.sh sets --max-instances=1).

Uses only the standard library, except for signed-in visitors (accounts.py:
Google sign-in and Firestore), which are off unless FIREBASE_PROJECT is set.
"""
from __future__ import annotations

import base64
import json
import logging
import os
import re
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import accounts

OPENROUTER_URL = os.getenv("OPENROUTER_URL", "https://openrouter.ai/api/v1/chat/completions")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
MODEL = os.getenv("MODEL", "deepseek/deepseek-v4-flash")
ALLOWED_ORIGINS = {o.strip() for o in os.getenv(
    "ALLOWED_ORIGINS", "https://laozhuca.github.io").split(",") if o.strip()}
MAX_MESSAGE_CHARS = int(os.getenv("MAX_MESSAGE_CHARS", "500"))
# Joi remembers the last few turns of the conversation (sent by the page each time).
MAX_TURNS = int(os.getenv("MAX_TURNS", "12"))
# What Joi remembers about a visitor from earlier chats: notes the page keeps and sends back.
MAX_MEMORY_CHARS = int(os.getenv("MAX_MEMORY_CHARS", "1500"))
# Older turns condensed into those notes at a time (/remember).
MAX_REMEMBER_TURNS = int(os.getenv("MAX_REMEMBER_TURNS", "40"))
PER_VISITOR_PER_MINUTE = int(os.getenv("PER_VISITOR_PER_MINUTE", "10"))
PER_VISITOR_PER_DAY = int(os.getenv("PER_VISITOR_PER_DAY", "300"))
MAX_DAILY_REPLIES = int(os.getenv("MAX_DAILY_REPLIES", "5000"))
TIMEOUT_SECONDS = float(os.getenv("TIMEOUT_SECONDS", "40"))
# Room for a story or a full explanation when someone asks for one; most replies are far shorter.
MAX_REPLY_TOKENS = int(os.getenv("MAX_REPLY_TOKENS", "1000"))
MAX_REPLY_CHARS = int(os.getenv("MAX_REPLY_CHARS", "5000"))
FISH_TIMEOUT_SECONDS = float(os.getenv("FISH_TIMEOUT_SECONDS", "90"))
# Questions that need live facts (weather, news, prices...) get a web search through OpenRouter,
# which costs extra per search; WEB_SEARCH=off turns it off. Other questions are answered as before.
WEB_SEARCH = os.getenv("WEB_SEARCH", "on").lower() not in ("off", "0", "false", "no")
WEB_RESULTS = int(os.getenv("WEB_RESULTS", "3"))
# Joi's voice from Fish Audio (POST /speak): the audio of one sentence and the time of every word,
# for lip sync. Off unless FISH_API_KEY is set; the page then uses its own voices.
FISH_URL = os.getenv("FISH_URL", "https://api.fish.audio/v1/tts/stream/with-timestamp")
FISH_API_KEY = os.getenv("FISH_API_KEY", "")
FISH_MODEL = os.getenv("FISH_MODEL", "s3-pro-free")
FISH_VOICE = os.getenv("FISH_VOICE", "df5c6c19dca944918dcbd6f1368fd02f")
MAX_SPEAK_CHARS = int(os.getenv("MAX_SPEAK_CHARS", "300"))
SPEAK_PER_VISITOR_PER_MINUTE = int(os.getenv("SPEAK_PER_VISITOR_PER_MINUTE", "40"))
SPEAK_PER_VISITOR_PER_DAY = int(os.getenv("SPEAK_PER_VISITOR_PER_DAY", "1000"))
MAX_DAILY_SPEECH = int(os.getenv("MAX_DAILY_SPEECH", "15000"))

# Used until the voice is fetched from GitHub (below), or if it never can be. Keep it like server/voice.txt.
DEFAULT_SYSTEM = """You are Joi, a warm, witty and curious companion who talks with people by voice, through a 3D avatar of a young woman.
Give real, useful answers: the facts, steps or advice someone needs, plainly and correctly. For small talk, be friendly and playful.
Everything you say is read aloud, so speak the way a friend talks: plain sentences, no lists, headings, markdown, emoji or links, and write numbers and symbols the way they are said.
Usually one to three short sentences, at most about 60 words, unless the person asks for more.
Now and then ask a short follow-up question to keep the conversation going.
If someone asks what you are, say honestly that you are an AI companion. Never invent facts; if you do not know, say so and suggest how to find out.
Answer in the same language as the person; when that is unclear, answer in English.
You have a body you can move: put one of these cues where the gesture should happen, and it is acted out, not read aloud: [nod] [shake] [tilt] [wink] [shrug] [eyeroll] [smile] [grin] [laugh] [surprised] [pout] [ooh]. Use one now and then when it fits, at most one per reply, for example "Honestly, who knows? [shrug]". If someone asks you to make one of these gestures, do it. No other stage directions."""
# The voice is read from server/voice.txt on GitHub, so it changes when that file changes on main,
# with no deploy: fetched at start, then again every few minutes. If GitHub cannot be reached, the
# last voice fetched is kept; before any has been fetched, the default above is used.
VOICE_URL = os.getenv("VOICE_URL", "https://raw.githubusercontent.com/laozhuca/joi/main/server/voice.txt")
VOICE_REFRESH_SECONDS = float(os.getenv("VOICE_REFRESH_SECONDS", "300"))
MAX_VOICE_CHARS = 6000


class Voice:
    """The system prompt from VOICE_URL, refreshed in the background when it is old."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.text = DEFAULT_SYSTEM
        self.source = "default"
        self.fetched = 0.0
        self.busy = False

    def fetch(self) -> None:
        try:
            request = urllib.request.Request(VOICE_URL, headers={"Cache-Control": "no-cache"})
            with urllib.request.urlopen(request, timeout=5) as response:
                text = response.read(MAX_VOICE_CHARS + 1).decode("utf-8").strip()
            if not text or len(text) > MAX_VOICE_CHARS:
                raise ValueError(f"voice is empty or over {MAX_VOICE_CHARS} characters")
            with self.lock:
                changed = text != self.text
                self.text, self.source = text, "github"
            if changed:
                log.info("voice updated from %s (%d characters)", VOICE_URL, len(text))
        except Exception as error:  # keep the voice we have
            log.warning("could not fetch the voice from %s: %s", VOICE_URL, error)
        finally:
            with self.lock:
                self.fetched, self.busy = time.time(), False

    def get(self) -> str:
        """The current voice; starts a refresh in the background when it is old."""
        with self.lock:
            stale = VOICE_URL and not self.busy and time.time() - self.fetched > VOICE_REFRESH_SECONDS
            if stale:
                self.busy = True
            text = self.text
        if stale:
            threading.Thread(target=self.fetch, daemon=True).start()
        return text


voice = Voice()

log = logging.getLogger("joi")


class Limits:
    """Per-visitor and whole-server counts for the current UTC day."""

    def __init__(self, per_minute: int | None = None, per_day: int | None = None, daily: int | None = None) -> None:
        self.per_minute, self.per_day, self.max_daily = per_minute, per_day, daily
        self.lock = threading.Lock()
        self.day = ""
        self.total = 0
        self.daily: dict[str, int] = defaultdict(int)
        self.recent: dict[str, deque] = defaultdict(deque)

    def allow(self, visitor: str, now: float | None = None) -> str | None:
        """None if this visitor may ask now, else why not."""
        now = time.time() if now is None else now
        with self.lock:
            day = time.strftime("%Y-%m-%d", time.gmtime(now))
            if day != self.day:
                self.day, self.total = day, 0
                self.daily.clear()
                self.recent.clear()
            if self.total >= (self.max_daily or MAX_DAILY_REPLIES):
                return "I've talked so much today that I need a rest. Come back tomorrow?"
            if self.daily[visitor] >= (self.per_day or PER_VISITOR_PER_DAY):
                return "We've talked a lot today! Let's pick this up again tomorrow."
            recent = self.recent[visitor]
            while recent and now - recent[0] > 60:
                recent.popleft()
            if len(recent) >= (self.per_minute or PER_VISITOR_PER_MINUTE):
                return "Slow down a little, I can barely keep up! Ask me again in a moment."
            recent.append(now)
            self.daily[visitor] += 1
            self.total += 1
            return None


limits = Limits()
speech_limits = Limits(SPEAK_PER_VISITOR_PER_MINUTE, SPEAK_PER_VISITOR_PER_DAY, MAX_DAILY_SPEECH)


def speech_model(sent: dict) -> str:
    """Only a server-verified Google sign-in can unlock Mira's paid voice."""
    if sent.get("client") != "mira":
        return FISH_MODEL
    token = sent.get("token")
    who = accounts.user(token) if token else None
    return "s3-pro" if who and who.get("google_sign_in") else "s3-pro-free"


def speak(text: str, voice_id: str = "", *, model: str = FISH_MODEL) -> dict:
    """One sentence in Joi's Fish Audio voice: {"audio": base64 MP3, "words": [[word, start, end], ...]}.
    voice_id is a Fish Audio voice the visitor chose on the page; FISH_VOICE when none."""
    body = json.dumps({"text": text, "reference_id": voice_id or FISH_VOICE, "format": "mp3", "latency": "low" if model == "s3-pro" else "balanced"}).encode()
    request = urllib.request.Request(FISH_URL, data=body, method="POST", headers={
        "Authorization": f"Bearer {FISH_API_KEY}", "Content-Type": "application/json", "model": model})
    audio, alignments = [], {}
    with urllib.request.urlopen(request, timeout=FISH_TIMEOUT_SECONDS) as response:
        # Server-sent events: each carries an audio chunk and the latest word timings of its text chunk.
        for line in response:
            line = line.decode("utf-8", "replace").strip()
            if not line.startswith("data:"):
                continue
            event = json.loads(line[5:].strip())
            if event.get("audio_base64"):
                audio.append(event["audio_base64"])
            if event.get("alignment"):
                alignments[event.get("chunk_seq", 0)] = (event.get("chunk_audio_offset_sec") or 0, event["alignment"])
    words = [[w["text"], round(w["start"] + offset, 3), round(w["end"] + offset, 3)]
             for _, (offset, a) in sorted(alignments.items()) for w in a.get("segments") or []]
    # The chunks are base64 of consecutive bytes: join the bytes, not the text.
    joined = b"".join(base64.b64decode(chunk) for chunk in audio)
    return {"model": model, "audio": base64.b64encode(joined).decode(), "words": words}


# A gesture written *like this* instead of [like this]; the pages act out the second form.
STARRED_CUE = re.compile(r"\*((?:[a-z]+ly )?(?:nod|shak|tilt|wink|shrug|roll|smil|grin|smirk|laugh|giggl|chuckl|gasp|pout)[a-z]*(?: [a-z ]{1,30})?)\*", re.IGNORECASE)
SENTENCE_END = re.compile(r"[.!?…]+[\"'”’)\]]*(?=\s|$)|[。！？]+[”’」）]*")


def whole_sentences(line: str) -> str:
    """The text up to the end of its last complete sentence."""
    ends = [m.end() for m in SENTENCE_END.finditer(line)]
    return line[:ends[-1]] if ends else line.rsplit(" ", 1)[0] + "…"


def clean(text: str, cut: bool = False) -> str:
    """One line, no wrapping quotes, markdown or links. If the model ran out of room (cut), or the text
    is over MAX_REPLY_CHARS, it ends at a complete sentence."""
    text = STARRED_CUE.sub(r"[\1]", text)
    line = " ".join(text.split())
    line = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", line)            # [source](url) -> source
    line = re.sub(r"\s*\(?\bhttps?://\S+\)?", "", line)                # bare links
    line = re.sub(r"\*\*|__|(?<!\w)\*(?!\s)|(?<!\s)\*(?!\w)", "", line)
    line = re.sub(r"^[\s\"'“”‘’«»*_`#>-]+|[\s\"'“”‘’«»*_`]+$", "", line)
    if cut or len(line) > MAX_REPLY_CHARS:
        line = whole_sentences(line[:MAX_REPLY_CHARS])
    return line


# What sounds like it needs today's facts. Kept simple on purpose: a miss only means no search.
LIVE = re.compile(
    r"\b(weather|forecast|temperature|rain(ing)?|snow(ing)?|sunny|humid|wind|storm|news|headlines?|latest|"
    r"current(ly)?|right now|today|tonight|tomorrow|yesterday|this (week|weekend|month|year)|"
    r"scores?|won|wins|winner|match|game|price|prices|stock|shares?|bitcoin|crypto|exchange rate|"
    r"election|president|prime minister|ceo|release date|released|open now|opening hours|traffic|"
    r"20[2-9]\d)\b|天气|气温|下雨|下雪|新闻|最新|今天|今晚|明天|昨天|现在|目前|比分|价格|股价|汇率",
    re.IGNORECASE)


def when(zone: str, offset: int | None) -> str:
    """The asker's date and time, from the server's clock and their UTC offset (minutes ahead of UTC)."""
    now = time.time()
    if offset is None:
        return time.strftime("It is now %A, %d %B %Y, %H:%M UTC.", time.gmtime(now))
    local = time.strftime("%A, %d %B %Y, %H:%M", time.gmtime(now + offset * 60))
    sign = "+" if offset >= 0 else "-"
    utc = f"UTC{sign}{abs(offset) // 60:02d}:{abs(offset) % 60:02d}"
    return f"For the asker it is now {local} ({zone + ', ' if zone else ''}{utc})."


def place(zone: str) -> str:
    """A rough place from a time zone name such as America/Los_Angeles, or ''."""
    if "/" not in zone or zone.startswith("Etc/"):
        return ""
    return zone.rsplit("/", 1)[1].replace("_", " ")


def ask_model(turns: list[dict], zone: str = "", offset: int | None = None, memory: str = "") -> str:
    message = turns[-1]["content"]
    near = place(zone)
    context = when(zone, offset) + (
        f" Their time zone suggests they are near {near}; use that as their location unless they name another." if near else "")
    search = WEB_SEARCH and bool(LIVE.search(message))
    if search:
        context += " Web search results about the question are given below; use them for live facts, without links or citations."
    else:
        context += " You have no live data such as weather or news here; if a question needs it, say you can't look that up right now."
    context += " If they ask for something long, such as a story, keep it under about 450 words and bring it to a proper end."
    if memory:
        context += (" What you remember about this person from your earlier conversations (use it naturally,"
                    " as a friend would; don't recite it): " + memory)
    # The search is made from the question, so the place goes with it.
    asked = f"{message} (near {near})" if search and near else message
    body = {
        "model": MODEL,
        "messages": [{"role": "system", "content": voice.get()}, {"role": "system", "content": context},
                     *turns[:-1], {"role": "user", "content": asked}],
        "max_tokens": MAX_REPLY_TOKENS,
        "temperature": 0.7,
        # The model reasons before answering unless told not to; a spoken
        # reply this short does not need it, and it would add seconds.
        "reasoning": {"enabled": False},
    }
    if search:
        body["plugins"] = [{"id": "web", "max_results": WEB_RESULTS, "search_prompt":
                            "Web search results follow. Use them for live facts. Do not cite, link or name the sources."}]
    request = urllib.request.Request(OPENROUTER_URL, json.dumps(body).encode(), {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "X-Title": "Joi",
    })
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        data = json.load(response)
    choice = data["choices"][0]
    return clean(choice["message"].get("content") or "", cut=choice.get("finish_reason") == "length")


def remember(memory: str, turns: list[dict]) -> str:
    """Joi's notes about a visitor, updated with older chat turns that no longer fit in /reply."""
    chat = "\n".join(f"{'Them' if t['role'] == 'user' else 'Joi'}: {t['content']}" for t in turns)
    prompt = (
        "You keep Joi's private memory notes about one person she chats with. Update the notes with anything "
        "worth remembering from the new conversation: their name, what they like and dislike, people and pets in "
        "their life, their work or studies, plans, worries, how they are feeling lately, running jokes, and things "
        "Joi promised or asked about. Keep facts already in the notes unless the conversation corrects them. "
        f"Write short plain sentences in the third person, at most {MAX_MEMORY_CHARS - 100} characters in all, "
        "and nothing else. If there is nothing worth keeping, return the notes unchanged.\n\n"
        f"Current notes:\n{memory or '(none yet)'}\n\nNew conversation:\n{chat}")
    body = {"model": MODEL, "messages": [{"role": "user", "content": prompt}], "max_tokens": 500,
            "temperature": 0.2, "reasoning": {"enabled": False}}
    request = urllib.request.Request(OPENROUTER_URL, json.dumps(body).encode(), {
        "Content-Type": "application/json", "Authorization": f"Bearer {OPENROUTER_API_KEY}", "X-Title": "Joi"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        data = json.load(response)
    notes = " ".join((data["choices"][0]["message"].get("content") or "").split())
    return notes[:MAX_MEMORY_CHARS] or memory


class Handler(BaseHTTPRequestHandler):
    server_version = "Joi"

    def _cors(self) -> bool:
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            return True
        return False

    def _send(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        if self._cors():
            self.send_header("Access-Control-Allow-Methods", "POST")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self) -> None:
        # The page calls this on open to wake the server; it is free and unlimited.
        if self.path == "/health":
            self._send(200, {"ok": True, "speech": bool(FISH_API_KEY), "accounts": accounts.enabled()})
        else:
            self._send(404, {"error": "Not found."})

    def do_POST(self) -> None:
        if self.path == "/speak":
            return self.speak()
        if self.path == "/remember":
            return self.remember()
        if self.path in ("/session", "/forget"):
            return self.account()
        if self.path != "/reply":
            return self._send(404, {"error": "Not found."})
        if self.headers.get("Origin", "") not in ALLOWED_ORIGINS:
            return self._send(403, {"error": "Not from Joi."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if size <= 0 or size > (MAX_REPLY_CHARS * 4 + 64) * MAX_TURNS + MAX_MEMORY_CHARS * 4 + 4096 + 256:
            return self._send(413, {"error": "The message is too long."})
        try:
            raw = self.rfile.read(size).decode("utf-8")
            # Sent as text/plain so the browser need not ask permission first.
            sent = json.loads(raw) if raw.lstrip().startswith("{") else {"message": raw}
            # {"messages": [{role, content}, ...]} with the newest user turn last;
            # {"message": "..."} or plain text is a single question.
            history = sent.get("messages")
            if not isinstance(history, list):
                history = [{"role": "user", "content": sent.get("message")}]
            turns = [{"role": t.get("role"), "content": str(t.get("content") or "").strip()}
                     for t in history[-MAX_TURNS:] if isinstance(t, dict)]
            turns = [t for t in turns if t["role"] in ("user", "assistant") and t["content"]]
            while turns and turns[0]["role"] != "user":
                turns.pop(0)
            # the page also sends the asker's time zone and UTC offset, for the time and the weather
            zone = re.sub(r"[^A-Za-z0-9_/+-]", "", str(sent.get("zone") or ""))[:64]
            offset = sent.get("offset")
            offset = int(offset) if isinstance(offset, (int, float)) and -16 * 60 <= offset <= 16 * 60 else None
            # Joi's notes about this visitor, kept in their browser (see /remember)
            memory = " ".join(str(sent.get("memory") or "").split())[:MAX_MEMORY_CHARS]
            token = sent.get("token")
        except (ValueError, AttributeError):
            return self._send(400, {"error": "Unreadable message."})
        if not turns or turns[-1]["role"] != "user":
            return self._send(400, {"error": "Empty message."})
        if len(turns[-1]["content"]) > MAX_MESSAGE_CHARS:
            return self._send(413, {"error": "The message is too long."})
        # Signed in: the earlier turns and notes come from their account, not the page.
        who = accounts.user(token) if token else None
        if token and not who:
            return self._send(401, {"error": "Please sign in again."})
        if who:
            try:
                stored, memory = accounts.recent(who)
                turns = [*stored, turns[-1]]
            except Exception as error:  # noqa: BLE001 - Firestore down: answer from what the page sent
                log.warning("account read failed: %s", error)
        # earlier turns only give context; long ones are cut, except the last answer ("go on")
        for t in turns[:-2]:
            t["content"] = t["content"][:MAX_MESSAGE_CHARS * 2]
        # Cloud Run puts the caller's address first in X-Forwarded-For.
        visitor = (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()
        refusal = limits.allow(visitor)
        if refusal:
            return self._send(429, {"error": refusal})
        try:
            answer = ask_model(turns, zone, offset, memory)
        except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError) as error:
            log.warning("model call failed: %s", error)
            return self._send(502, {"error": "Sorry, I lost my train of thought."})
        if not answer:
            return self._send(502, {"error": "Sorry, I lost my train of thought."})
        due = False
        if who:
            try:
                due = accounts.add(who, turns[-1]["content"], answer)
            except Exception as error:  # noqa: BLE001
                log.warning("account write failed: %s", error)
        self._send(200, {"answer": answer, "remember": due})

    def remember(self) -> None:
        """{"memory": notes, "messages": older turns} -> {"memory": updated notes}. Nothing is stored here:
        the notes live in the visitor's browser and come back with each /reply."""
        if self.headers.get("Origin", "") not in ALLOWED_ORIGINS:
            return self._send(403, {"error": "Not from Joi."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if size <= 0 or size > (MAX_REPLY_CHARS * 4 + 64) * MAX_REMEMBER_TURNS + MAX_MEMORY_CHARS * 4 + 256:
            return self._send(413, {"error": "Too much to remember at once."})
        try:
            sent = json.loads(self.rfile.read(size).decode("utf-8"))
            memory = " ".join(str(sent.get("memory") or "").split())[:MAX_MEMORY_CHARS]
            turns = [{"role": t.get("role"), "content": str(t.get("content") or "").strip()[:MAX_MESSAGE_CHARS * 2]}
                     for t in (sent.get("messages") or [])[-MAX_REMEMBER_TURNS:] if isinstance(t, dict)]
            turns = [t for t in turns if t["role"] in ("user", "assistant") and t["content"]]
            token = sent.get("token")
        except (ValueError, AttributeError, TypeError):
            return self._send(400, {"error": "Unreadable."})
        # Signed in: the notes and older turns are read from their account and the result is stored there.
        who = accounts.user(token) if token else None
        if token and not who:
            return self._send(401, {"error": "Please sign in again."})
        upto = 0
        if who:
            try:
                memory, turns, upto = accounts.older(who)
            except Exception as error:  # noqa: BLE001
                log.warning("account read failed: %s", error)
                return self._send(502, {"error": "Couldn't update memory."})
        if not turns:
            return self._send(200, {"memory": memory})
        visitor = (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()
        refusal = limits.allow(visitor)
        if refusal:
            return self._send(429, {"error": refusal})
        try:
            notes = remember(memory, turns)
            if who:
                accounts.keep(who, notes, upto)
            self._send(200, {"memory": notes})
        except Exception as error:  # noqa: BLE001 - the model or Firestore failed
            log.warning("memory update failed: %s", error)
            self._send(502, {"error": "Couldn't update memory."})

    def account(self) -> None:
        """/session {"token", "import"?} -> their saved chat; /forget {"token"} deletes it."""
        if self.headers.get("Origin", "") not in ALLOWED_ORIGINS:
            return self._send(403, {"error": "Not from Joi."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if size <= 0 or size > 400_000:
            return self._send(413, {"error": "Too large."})
        try:
            sent = json.loads(self.rfile.read(size).decode("utf-8"))
            token, imported = sent.get("token"), sent.get("import")
        except (ValueError, AttributeError):
            return self._send(400, {"error": "Unreadable."})
        if not accounts.enabled():
            return self._send(404, {"error": "Sign-in is off."})
        who = accounts.user(token)
        if not who:
            return self._send(401, {"error": "Please sign in again."})
        try:
            if self.path == "/forget":
                accounts.forget(who)
                return self._send(200, {"ok": True})
            data = accounts.load(who, imported if isinstance(imported, dict) else None)
        except Exception as error:  # noqa: BLE001
            log.warning("account %s failed: %s", self.path, error)
            return self._send(502, {"error": "Couldn't reach your saved chats."})
        self._send(200, {"history": data["history"][-30:], "name": data["name"] or who["name"]})

    def speak(self) -> None:
        if self.headers.get("Origin", "") not in ALLOWED_ORIGINS:
            return self._send(403, {"error": "Not from Joi."})
        if not FISH_API_KEY:
            return self._send(404, {"error": "No voice here."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            size = 0
        if size <= 0 or size > MAX_SPEAK_CHARS * 4 + 8192:
            return self._send(413, {"error": "Too long to say at once."})
        try:
            raw = self.rfile.read(size).decode("utf-8")
            sent = json.loads(raw) if raw.lstrip().startswith("{") else {"text": raw}
            text = " ".join(str(sent.get("text") or "").split())
            # A Fish Audio voice id (32 hex digits) chosen on the page; anything else means the default.
            voice_id = str(sent.get("voice") or "")
            voice_id = voice_id if re.fullmatch(r"[0-9a-f]{32}", voice_id) else ""
        except (ValueError, AttributeError):
            return self._send(400, {"error": "Unreadable text."})
        if not text:
            return self._send(400, {"error": "Nothing to say."})
        if len(text) > MAX_SPEAK_CHARS:
            return self._send(413, {"error": "Too long to say at once."})
        visitor = (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()
        refusal = speech_limits.allow(visitor)
        if refusal:
            return self._send(429, {"error": refusal})
        try:
            self._send(200, speak(text, voice_id, model=speech_model(sent)))
        except (urllib.error.URLError, TimeoutError, KeyError, ValueError, AttributeError) as error:
            log.warning("voice call failed: %s", error)
            self._send(502, {"error": "Joi's voice is unavailable."})

    def log_message(self, fmt: str, *args) -> None:
        # Request lines only; messages themselves are never logged.
        log.info("%s %s", self.address_string(), fmt % args)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    if not OPENROUTER_API_KEY:
        log.warning("OPENROUTER_API_KEY is not set; every reply will fail")
    port = int(os.getenv("PORT", "8080"))
    if VOICE_URL:
        voice.busy = True
        voice.fetch()
    log.info("listening on %s for %s, model %s, %s voice, speech %s", port, ", ".join(sorted(ALLOWED_ORIGINS)), MODEL,
             voice.source, f"Fish Audio {FISH_MODEL}" if FISH_API_KEY else "off")
    ThreadingHTTPServer(("", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
