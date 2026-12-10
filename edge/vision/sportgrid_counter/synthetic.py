"""Syntetyczne trajektorie (bez kamery) do testów i trybu replay. DANE SYNTETYCZNE.

Bramka domyślna (kadr z góry/skosu na wejście): linia A u dołu kadru (y=0.75), linia B wyżej (y=0.45),
korytarz między nimi x∈[0.3, 0.7]. Ruch w górę kadru = wejście (IN).
"""
from __future__ import annotations

from .geometry import GateGeometry
from .tracker import Detection

DEFAULT_GATE = {
    "lineA": [[0.25, 0.75], [0.75, 0.75]],
    "lineB": [[0.25, 0.45], [0.75, 0.45]],
    "corridor": [[0.3, 0.45], [0.7, 0.45], [0.7, 0.75], [0.3, 0.75]],
    "roi": [[0.05, 0.05], [0.95, 0.05], [0.95, 0.98], [0.05, 0.98]],
    "hysteresis": 0.02,
}

W, H = 0.08, 0.2  # rozmiar bbox osoby (znormalizowany)


def det_at(x: float, foot_y: float, conf: float = 0.85) -> Detection:
    return Detection(bbox=(x - W / 2, foot_y - H, W, H), confidence=conf)


def path(points: list[tuple[float, float]], steps_per_segment: int = 6) -> list[tuple[float, float]]:
    out = []
    for (x1, y1), (x2, y2) in zip(points, points[1:]):
        for i in range(steps_per_segment):
            f = i / steps_per_segment
            out.append((x1 + (x2 - x1) * f, y1 + (y2 - y1) * f))
    out.append(points[-1])
    return out


# Scenariusze: lista „osób”, każda = (klatka startowa, ścieżka punktów stóp, pewność, klatki bez detekcji)
SCENARIOS: dict[str, dict] = {
    "walk_in": {"people": [(0, path([(0.5, 0.92), (0.5, 0.6), (0.5, 0.3)]), 0.85, set())], "expect": {"IN": 1, "OUT": 0}},
    "walk_out": {"people": [(0, path([(0.5, 0.3), (0.5, 0.6), (0.5, 0.92)]), 0.85, set())], "expect": {"IN": 0, "OUT": 1}},
    "hesitate_on_line": {
        "people": [(0, path([(0.5, 0.92), (0.5, 0.76), (0.5, 0.74), (0.5, 0.76), (0.5, 0.74), (0.5, 0.76), (0.5, 0.92)], 4), 0.85, set())],
        "expect": {"IN": 0, "OUT": 0},
    },
    "reversal": {"people": [(0, path([(0.5, 0.92), (0.5, 0.6), (0.5, 0.92)]), 0.85, set())], "expect": {"IN": 0, "OUT": 0}},
    "queue_sideways_exit": {
        "people": [(0, path([(0.5, 0.92), (0.5, 0.62), (0.88, 0.62), (0.88, 0.3)]), 0.85, set())],
        "expect": {"IN": 0, "OUT": 0},
    },
    "two_people_together": {
        "people": [
            (0, path([(0.4, 0.92), (0.4, 0.6), (0.4, 0.3)]), 0.8, set()),
            (0, path([(0.6, 0.92), (0.6, 0.6), (0.6, 0.3)]), 0.8, set()),
        ],
        "expect": {"IN": 2, "OUT": 0},
    },
    "exit_and_reenter": {
        "people": [(0, path([(0.5, 0.3), (0.5, 0.6), (0.5, 0.92), (0.5, 0.6), (0.5, 0.3)]), 0.85, set())],
        "expect": {"IN": 1, "OUT": 1},
    },
    "lost_in_corridor": {"people": [(0, path([(0.5, 0.92), (0.5, 0.6)]), 0.85, set())], "expect": {"IN": 0, "OUT": 0}},
    "long_occlusion_mid_transit": {
        "people": [(0, path([(0.5, 0.92), (0.5, 0.6), (0.5, 0.3)], 10), 0.85, set(range(11, 18)))],
        "expect": {"IN": 0, "OUT": 0},
    },
    "short_occlusion_mid_transit": {
        "people": [(0, path([(0.5, 0.92), (0.5, 0.6), (0.5, 0.3)], 10), 0.85, {12, 13})],
        "expect": {"IN": 1, "OUT": 0},
    },
    "spawn_in_corridor": {"people": [(0, path([(0.5, 0.6), (0.5, 0.3)]), 0.85, set())], "expect": {"IN": 0, "OUT": 0}},
    "outside_roi_ignored": {"people": [(0, path([(0.99, 0.92), (0.99, 0.3)]), 0.85, set())], "expect": {"IN": 0, "OUT": 0}},
    "low_confidence_walk_in": {"people": [(0, path([(0.5, 0.92), (0.5, 0.6), (0.5, 0.3)]), 0.32, set())], "expect": {"IN": 1, "OUT": 0}},
}


def frames(scenario: dict, duplicate_detections: bool = False) -> list[list[Detection]]:
    """Detekcje per klatka. duplicate_detections=True dodaje drugi, prawie identyczny bbox (podwójna detekcja)."""
    people = scenario["people"]
    n = max(start + len(pts) for start, pts, _, _ in people) + 12  # + klatki na zakończenie ścieżek
    out: list[list[Detection]] = [[] for _ in range(n)]
    for start, pts, conf, gaps in people:
        for i, (x, y) in enumerate(pts):
            if i in gaps:
                continue
            out[start + i].append(det_at(x, y, conf))
            if duplicate_detections:
                out[start + i].append(det_at(x + 0.004, y + 0.003, conf * 0.9))
    return out


def default_gate() -> GateGeometry:
    return GateGeometry.from_dict(DEFAULT_GATE)
