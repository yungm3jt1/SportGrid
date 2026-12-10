"""Prosty tracker IoU z krótkotrwałymi, lokalnymi ID (bez identyfikacji osób, bez cech wyglądu).

ID istnieje tylko w pamięci, dopóki osoba jest w kadrze; po zniknięciu jest zapominane.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable

BBox = tuple[float, float, float, float]  # x, y, w, h (znormalizowane)


@dataclass(frozen=True)
class Detection:
    bbox: BBox
    confidence: float

    @property
    def foot(self) -> tuple[float, float]:
        """Punkt u stóp (środek dolnej krawędzi) — stabilniejszy niż środek bbox przy perspektywie."""
        x, y, w, h = self.bbox
        return (x + w / 2, y + h)


def iou(a: BBox, b: BBox) -> float:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    ix = max(0.0, min(ax + aw, bx + bw) - max(ax, bx))
    iy = max(0.0, min(ay + ah, by + bh) - max(ay, by))
    inter = ix * iy
    union = aw * ah + bw * bh - inter
    return inter / union if union > 0 else 0.0


def suppress_duplicates(dets: Iterable[Detection], iou_threshold: float = 0.6) -> list[Detection]:
    """NMS: zduplikowane detekcje tej samej osoby (np. dwa nakładające się prostokąty) → jedna."""
    kept: list[Detection] = []
    for d in sorted(dets, key=lambda d: -d.confidence):
        if all(iou(d.bbox, k.bbox) < iou_threshold for k in kept):
            kept.append(d)
    return kept


@dataclass
class Track:
    id: int
    bbox: BBox
    confidence: float
    hits: int = 1
    missed: int = 0
    confirmed: bool = False
    confidences: list[float] = field(default_factory=list)

    @property
    def foot(self) -> tuple[float, float]:
        x, y, w, h = self.bbox
        return (x + w / 2, y + h)


class IouTracker:
    def __init__(self, iou_threshold: float = 0.25, max_missed: int = 8, min_hits: int = 2, max_foot_jump: float = 0.15):
        self.iou_threshold = iou_threshold
        self.max_missed = max_missed
        self.min_hits = min_hits
        self.max_foot_jump = max_foot_jump
        self.tracks: dict[int, Track] = {}
        self._next_id = 1

    def update(self, detections: list[Detection]) -> tuple[list[Track], list[Track]]:
        """Zwraca (aktywne potwierdzone ścieżki widoczne w tej klatce, ścieżki zakończone w tej klatce)."""
        unmatched = set(range(len(detections)))
        pairs = []
        for tid, t in self.tracks.items():
            for i, d in enumerate(detections):
                score = iou(t.bbox, d.bbox)
                fx, fy = t.foot
                dx, dy = d.foot
                close = ((fx - dx) ** 2 + (fy - dy) ** 2) ** 0.5 <= self.max_foot_jump
                if score >= self.iou_threshold or (close and score > 0):
                    pairs.append((score, tid, i))
        pairs.sort(key=lambda p: (-p[0], p[1], p[2]))
        matched_tracks: set[int] = set()
        for _, tid, i in pairs:
            if tid in matched_tracks or i not in unmatched:
                continue
            t = self.tracks[tid]
            d = detections[i]
            t.bbox, t.confidence = d.bbox, d.confidence
            t.hits += 1
            t.missed = 0
            t.confidences.append(d.confidence)
            if t.hits >= self.min_hits:
                t.confirmed = True
            matched_tracks.add(tid)
            unmatched.discard(i)

        ended: list[Track] = []
        for tid in list(self.tracks):
            if tid in matched_tracks:
                continue
            t = self.tracks[tid]
            t.missed += 1
            if t.missed > self.max_missed:
                ended.append(self.tracks.pop(tid))

        for i in sorted(unmatched):
            d = detections[i]
            self.tracks[self._next_id] = Track(id=self._next_id, bbox=d.bbox, confidence=d.confidence, confidences=[d.confidence])
            self._next_id += 1

        visible = [t for t in self.tracks.values() if t.missed == 0 and t.confirmed]
        return visible, [t for t in ended if t.confirmed]
