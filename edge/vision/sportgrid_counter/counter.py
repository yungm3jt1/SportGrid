"""Licznik kierunkowy przejść: A (zewn.) → korytarz P → B (wewn.) = IN; odwrotnie = OUT.

Zasady (03_AGENT_ALGORITHMS_IOT.md, „Geometria i stan trackera”):
- liczymy dopiero po pełnym przejściu w kolejności, w rozsądnym czasie, z utrzymanym ID,
- odejście bokiem z korytarza, zawrócenie, zniknięcie w korytarzu, start w korytarzu → BRAK zliczenia (niepewność),
- histereza przy liniach: stanie na linii nie zmienia stanu, licznik nie rośnie z każdą klatką,
- jedno zdarzenie na przejście (debounce), unikalny eventId,
- wynik to anonimowy szacunek: bez tożsamości, bez obrazu. Nigdy nie steruje zamkiem.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import Enum
from typing import Callable

from .geometry import GateGeometry, Zone
from .tracker import Track


class State(Enum):
    UNKNOWN = "UNKNOWN"  # pojawił się w korytarzu / poza bramką — czekamy na jednoznaczną strefę
    OUTSIDE = "OUTSIDE"
    IN_CORRIDOR_FROM_A = "IN_CORRIDOR_FROM_A"
    INSIDE = "INSIDE"
    IN_CORRIDOR_FROM_B = "IN_CORRIDOR_FROM_B"


@dataclass(frozen=True)
class CountEvent:
    eventId: str
    observedAt: str
    direction: str  # "IN" | "OUT"
    confidence: float

    def to_json(self) -> dict:
        return {"eventId": self.eventId, "observedAt": self.observedAt, "direction": self.direction, "confidence": self.confidence}


@dataclass
class _TrackState:
    state: State = State.UNKNOWN
    entered_at: float = 0.0
    transit_confidences: list[float] = field(default_factory=list)
    transit_gaps: int = 0


@dataclass
class CounterStats:
    ins: int = 0
    outs: int = 0
    reversals: int = 0
    sideways_exits: int = 0
    lost_in_corridor: int = 0
    timeouts: int = 0
    low_confidence: int = 0

    @property
    def uncertain(self) -> int:
        return self.lost_in_corridor + self.timeouts

    @property
    def estimated_occupancy(self) -> int:
        """max(0, IN − OUT). Szacunek: zależy od momentu startu licznika i utraconych ścieżek."""
        return max(0, self.ins - self.outs)


@dataclass
class CounterConfig:
    max_transit_s: float = 10.0
    min_confidence: float = 0.35  # poniżej — zdarzenie nadal wysyłane, ale oznaczone jako niskiej pewności
    gap_penalty: float = 0.1  # obniżenie pewności za każdą klatkę bez detekcji w trakcie przejścia
    max_gap_frames: int = 5  # dłuższa przerwa w trakcie przejścia → nie zgadujemy, brak zliczenia


class DirectionalCounter:
    def __init__(
        self,
        gate: GateGeometry,
        config: CounterConfig | None = None,
        id_factory: Callable[[], str] | None = None,
        wall_clock: Callable[[], datetime] | None = None,
    ):
        self.gate = gate
        self.cfg = config or CounterConfig()
        self._wall = wall_clock or (lambda: datetime.now(timezone.utc))
        self.stats = CounterStats()
        self._tracks: dict[int, _TrackState] = {}
        self._new_id = id_factory or (lambda: f"cnt-{uuid.uuid4().hex}")

    def update(self, t: float, visible: list[Track], ended: list[Track], missing: list[Track] | None = None) -> list[CountEvent]:
        """t — czas obserwacji (s, monotoniczny); zwraca nowe zdarzenia z tej klatki."""
        events: list[CountEvent] = []
        for tr in missing or []:
            st = self._tracks.get(tr.id)
            if st and st.state in (State.IN_CORRIDOR_FROM_A, State.IN_CORRIDOR_FROM_B):
                st.transit_gaps += 1
        for tr in visible:
            ev = self._step(t, tr)
            if ev:
                events.append(ev)
        for tr in ended:
            st = self._tracks.pop(tr.id, None)
            if st and st.state in (State.IN_CORRIDOR_FROM_A, State.IN_CORRIDOR_FROM_B):
                self.stats.lost_in_corridor += 1  # utrata ID/okluzja w korytarzu — nie zgadujemy
        return events

    def _step(self, t: float, tr: Track) -> CountEvent | None:
        st = self._tracks.setdefault(tr.id, _TrackState())
        zone = self.gate.zone(tr.foot)
        if zone in (Zone.ON_LINE, Zone.OUT_OF_ROI):
            return None  # histereza / poza obszarem — brak zmiany stanu

        in_transit = st.state in (State.IN_CORRIDOR_FROM_A, State.IN_CORRIDOR_FROM_B)
        if in_transit and t - st.entered_at > self.cfg.max_transit_s:
            self.stats.timeouts += 1
            st.state = State.UNKNOWN
            in_transit = False

        if zone == Zone.SIDE:
            if in_transit:
                self.stats.sideways_exits += 1  # odejście bokiem (np. z kolejki) — brak zliczenia
            st.state = State.UNKNOWN
            return None

        if zone == Zone.OUTSIDE:
            if st.state == State.IN_CORRIDOR_FROM_A:
                self.stats.reversals += 1
            elif st.state == State.IN_CORRIDOR_FROM_B:
                return self._emit(t, tr, st, "OUT", State.OUTSIDE)
            st.state = State.OUTSIDE
            return None

        if zone == Zone.INSIDE:
            if st.state == State.IN_CORRIDOR_FROM_B:
                self.stats.reversals += 1
            elif st.state == State.IN_CORRIDOR_FROM_A:
                return self._emit(t, tr, st, "IN", State.INSIDE)
            st.state = State.INSIDE
            return None

        # Zone.CORRIDOR
        if st.state == State.OUTSIDE:
            st.state, st.entered_at, st.transit_confidences, st.transit_gaps = State.IN_CORRIDOR_FROM_A, t, [tr.confidence], 0
        elif st.state == State.INSIDE:
            st.state, st.entered_at, st.transit_confidences, st.transit_gaps = State.IN_CORRIDOR_FROM_B, t, [tr.confidence], 0
        elif in_transit:
            st.transit_confidences.append(tr.confidence)
        # UNKNOWN w korytarzu (np. pojawił się w środku) — pozostaje UNKNOWN
        return None

    def _emit(self, t: float, tr: Track, st: _TrackState, direction: str, next_state: State) -> CountEvent | None:
        st.transit_confidences.append(tr.confidence)
        if st.transit_gaps > self.cfg.max_gap_frames:
            self.stats.lost_in_corridor += 1  # długa okluzja w trakcie przejścia — nie zgadujemy
            st.state = next_state
            return None
        mean = sum(st.transit_confidences) / len(st.transit_confidences)
        confidence = round(max(0.0, min(1.0, mean - self.cfg.gap_penalty * st.transit_gaps)), 3)
        st.state = next_state
        if direction == "IN":
            self.stats.ins += 1
        else:
            self.stats.outs += 1
        if confidence < self.cfg.min_confidence:
            self.stats.low_confidence += 1
        observed = self._wall().astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        return CountEvent(eventId=self._new_id(), observedAt=observed, direction=direction, confidence=confidence)
