"""Walidacja licznika na RZECZYWISTYM, zgodzonym nagraniu względem ręcznej adnotacji (ground truth).

  python -m sportgrid_counter.evaluate --video klip.mp4 --truth klip.truth.json [--gate gate.json] [--out raport.json]
  python -m sportgrid_counter.evaluate --perf-only [--width 640 --height 480 --frames 200]   # tylko FPS/CPU (bez dokładności)

Nagranie NIE jest kopiowane ani zapisywane; przetwarzane klatka po klatce w pamięci. Wynik dotyczy wyłącznie danego
nagrania i ustawienia kamery — nie jest ogólną dokładnością.

Format adnotacji (klip.truth.json):
{
  "video": "klip.mp4", "consent": "kto i kiedy wyraził zgodę", "annotator": "…",
  "crossings": [ {"t": 3.2, "direction": "IN", "tags": ["close_pair"]}, {"t": 9.8, "direction": "OUT", "tags": ["occlusion"]} ],
  "nonCrossings": [ {"t": 6.0, "type": "SIDEWAYS_EXIT"}, {"t": 12.5, "type": "REVERSAL"} ]
}
Tagi przejść: close_pair (dwie osoby blisko), occlusion (zasłonięcie). Typy nie-przejść: SIDEWAYS_EXIT, REVERSAL, LOITER.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

from .counter import CounterConfig
from .geometry import GateGeometry
from .pipeline import CountingPipeline
from .synthetic import DEFAULT_GATE

TOLERANCE_S = 1.5  # zdarzenie przewidziane ≤ 1,5 s od adnotacji (ten sam kierunek) = trafienie


def match(predicted: list[dict], truth: list[dict], tol: float = TOLERANCE_S) -> dict:
    """Dopasowanie zachłanne po czasie, osobno dla kierunku. Zwraca TP/FP/FN i dopasowania."""
    used: set[int] = set()
    pairs = []
    for ti, g in sorted(enumerate(truth), key=lambda x: x[1]["t"]):
        best, best_dt = None, None
        for pi, p in enumerate(predicted):
            if pi in used or p["direction"] != g["direction"]:
                continue
            dt = abs(p["t"] - g["t"])
            if dt <= tol and (best_dt is None or dt < best_dt):
                best, best_dt = pi, dt
        if best is not None:
            used.add(best)
            pairs.append((ti, best))
    matched_truth = {ti for ti, _ in pairs}
    return {
        "tp": len(pairs),
        "fp": len(predicted) - len(used),
        "fn": len(truth) - len(matched_truth),
        "matchedTruth": matched_truth,
        "unmatchedPredicted": [p for i, p in enumerate(predicted) if i not in used],
    }


def score(predicted: list[dict], truth: dict, stats, tol: float = TOLERANCE_S) -> dict:
    crossings = truth.get("crossings", [])
    out: dict = {"tolerance_s": tol}
    for d in ("IN", "OUT"):
        m = match([p for p in predicted if p["direction"] == d], [g for g in crossings if g["direction"] == d], tol)
        n = len([g for g in crossings if g["direction"] == d])
        out[d] = {
            "truth": n,
            "predicted": len([p for p in predicted if p["direction"] == d]),
            "correct": m["tp"],
            "falsePositives": m["fp"],
            "missed": m["fn"],
            "recall": round(m["tp"] / n, 3) if n else None,
            "precision": round(m["tp"] / (m["tp"] + m["fp"]), 3) if (m["tp"] + m["fp"]) else None,
        }
    allm = match(predicted, crossings, tol)
    for tag in ("close_pair", "occlusion"):
        idx = [i for i, g in enumerate(crossings) if tag in g.get("tags", [])]
        out[f"tag_{tag}"] = {"truth": len(idx), "correct": len([i for i in idx if i in allm["matchedTruth"]])}
    # Nie-przejścia: poprawnie, jeśli w oknie ±tol nie pojawiło się żadne fałszywe zdarzenie
    fps = allm["unmatchedPredicted"]
    for typ in ("SIDEWAYS_EXIT", "REVERSAL", "LOITER"):
        items = [x for x in truth.get("nonCrossings", []) if x["type"] == typ]
        wrong = [x for x in items if any(abs(p["t"] - x["t"]) <= tol for p in fps)]
        out[typ] = {"truth": len(items), "correctlyNotCounted": len(items) - len(wrong)}
    out["falsePositivesTotal"] = len(fps)
    out["uncertainTracks"] = stats.uncertain
    out["counterStats"] = {k: v for k, v in vars(stats).items()}
    return out


def cpu_sample():
    return time.perf_counter(), time.process_time()


def cpu_report(t0, c0, frames: int) -> dict:
    wall = time.perf_counter() - t0
    cpu = time.process_time() - c0
    cores = os.cpu_count() or 1
    return {
        "frames": frames,
        "wall_s": round(wall, 2),
        "fps": round(frames / wall, 1) if wall else None,
        "cpu_process_percent_of_one_core": round(100 * cpu / wall, 1) if wall else None,
        "cpu_percent_of_machine": round(100 * cpu / wall / cores, 1) if wall else None,
        "logical_cores": cores,
    }


def evaluate_video(video: str, truth_path: str, gate: GateGeometry, show: bool = False) -> dict:
    import cv2  # type: ignore

    from .detector import HogPersonDetector

    truth = json.loads(Path(truth_path).read_text(encoding="utf-8"))
    cap = cv2.VideoCapture(video)
    if not cap.isOpened():
        sys.exit(f"Nie można otworzyć nagrania: {video}")
    fps_src = cap.get(cv2.CAP_PROP_FPS) or 25.0
    det = HogPersonDetector()
    p = CountingPipeline(gate, CounterConfig())
    predicted: list[dict] = []
    n = 0
    t0, c0 = cpu_sample()
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = n / fps_src
        n += 1
        for e in p.process(t, det.detect(frame)):
            predicted.append({"t": round(t, 2), "direction": e.direction, "confidence": e.confidence})
        if show:
            cv2.imshow("walidacja (podglad, nic nie jest zapisywane)", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    perf = cpu_report(t0, c0, n)
    cap.release()
    p.flush(n / fps_src)
    return {
        "kind": "REAL_FOOTAGE_VALIDATION",
        "video": Path(video).name,
        "consent": truth.get("consent"),
        "sourceFps": fps_src,
        "detector": "OpenCV HOG (default people detector)",
        "accuracy": score(predicted, truth, p.counter.stats),
        "performance": perf,
        "predicted": predicted,
        "note": "Wynik dotyczy wyłącznie tego nagrania i ustawienia kamery. Licznik to szacunek; nie blokuje dostępu.",
    }


def perf_only(width: int, height: int, frames: int) -> dict:
    """Przepustowość detektora + potoku na syntetycznych klatkach (szum). NIE mierzy dokładności."""
    import numpy as np  # type: ignore

    from .detector import HogPersonDetector

    rng = np.random.default_rng(0)
    imgs = [rng.integers(0, 255, (height, width, 3), dtype=np.uint8) for _ in range(8)]
    det = HogPersonDetector()
    p = CountingPipeline(GateGeometry.from_dict(DEFAULT_GATE))
    det.detect(imgs[0])  # rozgrzewka
    t0, c0 = cpu_sample()
    for i in range(frames):
        p.process(i / 10, det.detect(imgs[i % len(imgs)]))
    return {
        "kind": "THROUGHPUT_ONLY_SYNTHETIC_FRAMES",
        "resolution": f"{width}x{height}",
        "detectorInputWidth": det.resize_width,
        "performance": cpu_report(t0, c0, frames),
        "note": "Pomiar przepustowości na tym komputerze na klatkach syntetycznych (szum). Nie mówi nic o dokładności liczenia.",
    }


def main(argv=None) -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="sportgrid_counter.evaluate", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--video")
    ap.add_argument("--truth")
    ap.add_argument("--gate")
    ap.add_argument("--out")
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--perf-only", action="store_true")
    ap.add_argument("--width", type=int, default=640)
    ap.add_argument("--height", type=int, default=480)
    ap.add_argument("--frames", type=int, default=200)
    a = ap.parse_args(argv)
    if a.perf_only:
        rep = perf_only(a.width, a.height, a.frames)
    else:
        if not a.video or not a.truth:
            sys.exit("Wymagane --video i --truth (albo --perf-only)")
        gate = GateGeometry.from_dict(json.loads(Path(a.gate).read_text(encoding="utf-8")) if a.gate else DEFAULT_GATE)
        rep = evaluate_video(a.video, a.truth, gate, a.show)
    text = json.dumps(rep, ensure_ascii=False, indent=2)
    if a.out:
        Path(a.out).write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
