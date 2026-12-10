"""Geometria bramki liczącej: dwie linie (A zewnętrzna, B wewnętrzna), korytarz P między nimi i ROI.

Współrzędne znormalizowane [0, 1] względem kadru (niezależne od rozdzielczości). Bez danych osobowych.
"""
from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Sequence

Point = tuple[float, float]


class Zone(Enum):
    OUTSIDE = "OUTSIDE"  # za linią A (strona wejścia z zewnątrz)
    CORRIDOR = "CORRIDOR"  # między A i B, wewnątrz wielokąta korytarza
    INSIDE = "INSIDE"  # za linią B (wnętrze obiektu)
    SIDE = "SIDE"  # między liniami, ale poza korytarzem → odejście w bok (np. z kolejki)
    ON_LINE = "ON_LINE"  # w strefie histerezy przy linii → bez zmiany stanu
    OUT_OF_ROI = "OUT_OF_ROI"


def point_in_polygon(p: Point, poly: Sequence[Point]) -> bool:
    x, y = p
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xin = x1 + (y - y1) * (x2 - x1) / (y2 - y1)
            if x < xin:
                inside = not inside
    return inside


def signed_distance(p: Point, a: Point, b: Point) -> float:
    """Odległość ze znakiem punktu od prostej a→b (znormalizowana)."""
    (x, y), (x1, y1), (x2, y2) = p, a, b
    dx, dy = x2 - x1, y2 - y1
    length = (dx * dx + dy * dy) ** 0.5
    if length == 0:
        raise ValueError("Linia o zerowej długości")
    return (dx * (y - y1) - dy * (x - x1)) / length


def centroid(poly: Sequence[Point]) -> Point:
    return (sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly))


@dataclass(frozen=True)
class GateGeometry:
    line_a: tuple[Point, Point]
    line_b: tuple[Point, Point]
    corridor: tuple[Point, ...]
    roi: tuple[Point, ...]
    hysteresis: float = 0.02

    def __post_init__(self) -> None:
        c = centroid(self.corridor)
        if not point_in_polygon(c, self.corridor):
            raise ValueError("Korytarz musi być wielokątem wypukłym (środek wewnątrz)")
        # Korytarz leży po „ujemnej” stronie obu linii — wyznaczamy znaki tak, by to było prawdą.
        object.__setattr__(self, "_sign_a", -1.0 if signed_distance(c, *self.line_a) > 0 else 1.0)
        object.__setattr__(self, "_sign_b", -1.0 if signed_distance(c, *self.line_b) > 0 else 1.0)
        if not point_in_polygon(c, self.roi):
            raise ValueError("Korytarz musi leżeć w ROI")

    def side_a(self, p: Point) -> float:
        """> 0: na zewnątrz (za linią A); < 0: po stronie korytarza."""
        return self._sign_a * signed_distance(p, *self.line_a)  # type: ignore[attr-defined]

    def side_b(self, p: Point) -> float:
        """> 0: wewnątrz obiektu (za linią B); < 0: po stronie korytarza."""
        return self._sign_b * signed_distance(p, *self.line_b)  # type: ignore[attr-defined]

    def zone(self, p: Point) -> Zone:
        if not point_in_polygon(p, self.roi):
            return Zone.OUT_OF_ROI
        sa, sb = self.side_a(p), self.side_b(p)
        h = self.hysteresis
        if abs(sa) <= h or abs(sb) <= h:
            return Zone.ON_LINE
        if sa > h:
            return Zone.OUTSIDE
        if sb > h:
            return Zone.INSIDE
        return Zone.CORRIDOR if point_in_polygon(p, self.corridor) else Zone.SIDE

    @staticmethod
    def from_dict(d: dict) -> "GateGeometry":
        def pts(xs):
            return tuple((float(x), float(y)) for x, y in xs)

        a, b = pts(d["lineA"]), pts(d["lineB"])
        return GateGeometry(
            line_a=(a[0], a[1]),
            line_b=(b[0], b[1]),
            corridor=pts(d["corridor"]),
            roi=pts(d["roi"]),
            hysteresis=float(d.get("hysteresis", 0.02)),
        )
