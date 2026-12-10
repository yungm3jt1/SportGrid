"""Potok: detekcje klatki → filtr ROI → NMS (duplikaty) → tracker → licznik kierunkowy.

Wejściem są wyłącznie prostokąty i pewności detekcji — potok nie widzi obrazu i niczego nie zapisuje.
"""
from __future__ import annotations

from typing import Callable

from .counter import CountEvent, CounterConfig, DirectionalCounter
from .geometry import GateGeometry, point_in_polygon
from .tracker import Detection, IouTracker, suppress_duplicates


class CountingPipeline:
    def __init__(
        self,
        gate: GateGeometry,
        config: CounterConfig | None = None,
        tracker: IouTracker | None = None,
        min_detection_confidence: float = 0.3,
        **counter_kwargs,
    ):
        self.gate = gate
        self.tracker = tracker or IouTracker()
        self.counter = DirectionalCounter(gate, config, **counter_kwargs)
        self.min_detection_confidence = min_detection_confidence
        self.on_event: Callable[[CountEvent], None] | None = None

    def process(self, t: float, detections: list[Detection]) -> list[CountEvent]:
        dets = [d for d in detections if d.confidence >= self.min_detection_confidence and point_in_polygon(d.foot, self.gate.roi)]
        dets = suppress_duplicates(dets)
        visible, ended = self.tracker.update(dets)
        missing = [tr for tr in self.tracker.tracks.values() if tr.missed > 0 and tr.confirmed]
        events = self.counter.update(t, visible, ended, missing)
        if self.on_event:
            for e in events:
                self.on_event(e)
        return events

    def flush(self, t: float) -> list[CountEvent]:
        """Koniec nagrania: kończy wszystkie ścieżki (te w korytarzu → niepewne, bez zliczenia)."""
        ended = [tr for tr in self.tracker.tracks.values() if tr.confirmed]
        self.tracker.tracks.clear()
        return self.counter.update(t, [], ended)
