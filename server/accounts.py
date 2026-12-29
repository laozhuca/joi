"""Signed-in visitors: Google sign-in through Firebase Auth, and each one's chat
with Joi kept in Firestore, so she remembers them on any device.

Off unless FIREBASE_PROJECT is set (deploy.sh sets it to the Cloud Run project);
then the page's Firebase ID tokens are checked here and the chat is stored in
Firestore, in a database of Joi's own (FIRESTORE_DATABASE, default "joi-chat"), so it
never touches other apps' data in the project's (default) database. Its
users/{uid} document holds:

  history         the last KEEP_TURNS turns [{role, content}]
  total           how many turns were ever added (history drops old ones)
  remembered      how many of those are already condensed into memory
  memory          Joi's notes about them (see joi.remember)
  name, updated   their first name, and when they last talked

On Cloud Run the client libraries sign in as the service's own account, which
deploy.sh gives the Firestore user role. Nothing else about the visitor is kept.
"""
from __future__ import annotations

import hashlib
import logging
import os
import threading
import time
from collections import defaultdict

PROJECT = os.getenv("FIREBASE_PROJECT", "")
DATABASE = os.getenv("FIRESTORE_DATABASE", "joi-chat")
KEEP_TURNS = int(os.getenv("KEEP_TURNS", "200"))
# Turns sent to the model with each reply, and how many more pile up before they
# are condensed into memory.
WINDOW = int(os.getenv("MAX_TURNS", "12"))
REMEMBER_EVERY = 8

log = logging.getLogger("joi.accounts")
_lock = threading.Lock()
_user_locks: dict[str, threading.Lock] = defaultdict(threading.Lock)
_tokens: dict[str, tuple[dict, float]] = {}
_db = _request = None
_ready = False


def enabled() -> bool:
    """True when sign-in is configured and its libraries load."""
    global _db, _request, _ready
    if not PROJECT:
        return False
    with _lock:
        if not _ready:
            try:
                from google.auth.transport import requests as google_requests
                from google.cloud import firestore
                import requests
                # One session, so Google's signing certificates are fetched once and reused.
                _request = google_requests.Request(session=requests.Session())
                _db = firestore.Client(project=PROJECT, database=DATABASE)
                _ready = True
            except Exception as error:  # noqa: BLE001 - a missing library or credentials turn accounts off
                log.warning("accounts off: %s", error)
                return False
    return True


def user(token) -> dict | None:
    """{"uid", "name"} for a valid Firebase ID token of this project, else None."""
    if not token or not isinstance(token, str) or len(token) > 4096 or not enabled():
        return None
    key = hashlib.sha256(token.encode()).hexdigest()
    now = time.time()
    with _lock:
        hit = _tokens.get(key)
        if hit and hit[1] > now:
            return hit[0]
    try:
        from google.oauth2 import id_token
        claims = id_token.verify_firebase_token(token, _request, audience=PROJECT)
    except Exception as error:  # noqa: BLE001 - expired, forged or for another project
        log.info("sign-in refused: %s", type(error).__name__)
        return None
    if not claims or not claims.get("sub"):
        return None
    found = {"uid": claims["sub"], "name": (claims.get("name") or "").split(" ")[0][:40]}
    found["google_sign_in"] = (
        claims.get("iss") == f"https://securetoken.google.com/{PROJECT}"
        and (claims.get("firebase") or {}).get("sign_in_provider") == "google.com"
    )
    with _lock:
        if len(_tokens) > 2000:
            _tokens.clear()
        _tokens[key] = (found, float(claims.get("exp", now + 300)))
    return found


def _doc(uid: str):
    return _db.collection("users").document(uid)


def _read(uid: str) -> dict:
    snap = _doc(uid).get()
    data = snap.to_dict() if snap.exists else {}
    return {"history": list(data.get("history") or []), "total": int(data.get("total") or 0),
            "remembered": int(data.get("remembered") or 0), "memory": str(data.get("memory") or ""),
            "name": str(data.get("name") or "")}


def load(who: dict, imported: dict | None = None) -> dict:
    """Their saved chat. A first sign-in takes over the chat kept in this browser, if any."""
    uid = who["uid"]
    with _user_locks[uid]:
        data = _read(uid)
        if not data["total"] and imported:
            history = [{"role": t.get("role"), "content": str(t.get("content") or "")[:1000]}
                       for t in (imported.get("history") or [])[-KEEP_TURNS:]
                       if isinstance(t, dict) and t.get("role") in ("user", "assistant") and t.get("content")]
            if history:
                memory = " ".join(str(imported.get("memory") or "").split())[:1500]
                data = {"history": history, "total": len(history), "remembered": 0, "memory": memory, "name": who["name"]}
                _write(uid, data)
        return data


def _write(uid: str, data: dict) -> None:
    from google.cloud import firestore
    _doc(uid).set({**data, "updated": firestore.SERVER_TIMESTAMP})


def recent(who: dict) -> tuple[list[dict], str]:
    """The turns for the next reply's context, and Joi's notes."""
    data = _read(who["uid"])
    return data["history"][-(WINDOW - 1):], data["memory"]


def add(who: dict, question: str, answer: str) -> bool:
    """Saves one exchange. True when enough older turns wait to be condensed (/remember)."""
    uid = who["uid"]
    with _user_locks[uid]:
        data = _read(uid)
        data["history"] = (data["history"] + [{"role": "user", "content": question},
                                              {"role": "assistant", "content": answer}])[-KEEP_TURNS:]
        data["total"] += 2
        data["name"] = who["name"] or data["name"]
        _write(uid, data)
        return data["total"] - WINDOW - data["remembered"] >= REMEMBER_EVERY


def older(who: dict) -> tuple[str, list[dict], int]:
    """Joi's notes, the turns not yet condensed into them (at most 40), and the count they reach."""
    data = _read(who["uid"])
    upto = data["total"] - WINDOW
    if upto <= data["remembered"]:
        return data["memory"], [], data["remembered"]
    dropped = data["total"] - len(data["history"])  # turns no longer in history
    start = max(0, data["remembered"] - dropped)
    return data["memory"], data["history"][start:upto - dropped][-40:], upto


def keep(who: dict, memory: str, upto: int) -> None:
    """Stores updated notes that cover the turns up to upto."""
    uid = who["uid"]
    with _user_locks[uid]:
        data = _read(uid)
        data["memory"], data["remembered"] = memory, max(data["remembered"], upto)
        _write(uid, data)


def forget(who: dict) -> None:
    """Deletes everything kept about them."""
    with _user_locks[who["uid"]]:
        _doc(who["uid"]).delete()
