"""Wysyłka anonimowych zdarzeń do POST /api/v1/devices/:id/count-events (kontrakt v1).

- tylko {eventId, observedAt, direction, confidence} — bez obrazu, bez cech osób,
- token urządzenia z env, nigdy w logach; weryfikacja TLS domyślna (HTTP tylko dla localhost),
- kolejka offline (JSONL) z ponawianiem; backend deduplikuje po eventId, więc ponowienie jest bezpieczne.
"""
from __future__ import annotations

import json
import os
import ssl
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import quote, urlparse

from .counter import CountEvent

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}


class CountEventSender:
    def __init__(self, base_url: str, device_id: str, token: str, spool_path: str | Path, timeout_s: float = 4.0, opener=None):
        u = urlparse(base_url)
        if u.scheme != "https" and u.hostname not in LOCAL_HOSTS:
            raise ValueError("Wymagany HTTPS dla adresu innego niż localhost (nie wyłączamy TLS).")
        self.url = f"{base_url.rstrip('/')}/api/v1/devices/{quote(device_id, safe='')}/count-events"
        self._token = token
        self.spool = Path(spool_path)
        self.timeout_s = timeout_s
        self._ssl = ssl.create_default_context()
        self._opener = opener  # testy: wstrzyknięta funkcja (url, data, headers) -> status

    def __repr__(self) -> str:  # nie ujawniaj tokenu w logach/debugerze
        return f"CountEventSender(url={self.url!r}, spool={str(self.spool)!r})"

    def enqueue(self, event: CountEvent) -> None:
        self.spool.parent.mkdir(parents=True, exist_ok=True)
        with self.spool.open("a", encoding="utf-8") as f:
            f.write(json.dumps(event.to_json()) + "\n")

    def _post(self, body: dict) -> int:
        data = json.dumps(body).encode()
        headers = {"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"}
        if self._opener:
            return self._opener(self.url, data, headers)
        req = urllib.request.Request(self.url, data=data, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=self.timeout_s, context=self._ssl if self.url.startswith("https") else None) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code
        except (urllib.error.URLError, TimeoutError, OSError):
            return -1

    def flush(self) -> dict:
        """Wysyła kolejkę. 2xx lub definitywne 4xx (poza 429) usuwa wpis; błąd sieci/5xx/429 zostawia do ponowienia."""
        if not self.spool.exists():
            return {"sent": 0, "rejected": 0, "pending": 0}
        lines = [ln for ln in self.spool.read_text(encoding="utf-8").splitlines() if ln.strip()]
        keep, sent, rejected = [], 0, 0
        for i, ln in enumerate(lines):
            status = self._post(json.loads(ln))
            if 200 <= status < 300:
                sent += 1
            elif 400 <= status < 500 and status != 429:
                rejected += 1
            else:
                keep.extend(lines[i:])  # sieć niedostępna — reszta czeka w kolejności
                break
        tmp = self.spool.with_suffix(".tmp")
        tmp.write_text("".join(ln + "\n" for ln in keep), encoding="utf-8")
        os.replace(tmp, self.spool)
        return {"sent": sent, "rejected": rejected, "pending": len(keep)}
