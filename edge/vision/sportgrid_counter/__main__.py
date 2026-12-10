"""SPORTGRID — anonimowy licznik wejść/wyjść (szacunek dla operatora, nigdy blokada dostępu).

  python -m sportgrid_counter replay [--scenario NAZWA|all] [--show] [--send]     # syntetyczne trajektorie, bez kamery
  python -m sportgrid_counter video --file nagranie.mp4 [--show] [--send]         # nagranie testowe (za zgodą)
  python -m sportgrid_counter live [--camera 0] [--show] [--send]                 # kamera skierowana na wejście (za zgodą)
  wspólne: --gate gate.json  --spool .spool/events.jsonl  --fps 10

Wysyłka (--send): COUNTER_API_BASE_URL, COUNTER_DEVICE_ID (domyślnie dev-pool-01-counter), COUNTER_DEVICE_TOKEN (z env, nie logowany).
Prywatność: brak rozpoznawania twarzy i identyfikacji; klatki NIE są zapisywane; ID ścieżek są lokalne i krótkotrwałe.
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
from .sender import CountEventSender
from .synthetic import DEFAULT_GATE, SCENARIOS, frames


def log(msg: str, **data) -> None:
    print(json.dumps({"t": time.strftime("%H:%M:%S"), "msg": msg, **data}, ensure_ascii=False), flush=True)


def build_sender(args) -> CountEventSender | None:
    if not args.send:
        return None
    base = os.environ.get("COUNTER_API_BASE_URL")
    token = os.environ.get("COUNTER_DEVICE_TOKEN")
    if not base or not token:
        sys.exit("--send wymaga COUNTER_API_BASE_URL i COUNTER_DEVICE_TOKEN (env)")
    return CountEventSender(base, os.environ.get("COUNTER_DEVICE_ID", "dev-pool-01-counter"), token, args.spool)


def draw(cv2, np, canvas, gate: GateGeometry, pipeline: CountingPipeline, label: str) -> None:
    h, w = canvas.shape[:2]
    px = lambda p: (int(p[0] * w), int(p[1] * h))  # noqa: E731
    cv2.polylines(canvas, [np.array([px(p) for p in gate.roi], np.int32)], True, (90, 90, 90), 1)
    cv2.polylines(canvas, [np.array([px(p) for p in gate.corridor], np.int32)], True, (160, 160, 0), 1)
    cv2.line(canvas, px(gate.line_a[0]), px(gate.line_a[1]), (0, 140, 255), 2)
    cv2.line(canvas, px(gate.line_b[0]), px(gate.line_b[1]), (0, 200, 0), 2)
    cv2.putText(canvas, "A (zewn.)", px(gate.line_a[0]), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 140, 255), 1)
    cv2.putText(canvas, "B (wewn.)", px(gate.line_b[0]), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 200, 0), 1)
    for tr in pipeline.tracker.tracks.values():
        if not tr.confirmed or tr.missed:
            continue
        x, y, bw, bh = tr.bbox
        cv2.rectangle(canvas, px((x, y)), px((x + bw, y + bh)), (255, 255, 255), 1)
        cv2.putText(canvas, f"#{tr.id}", px((x, y)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    s = pipeline.counter.stats
    lines = [
        f"IN {s.ins}  OUT {s.outs}  ~obecnych {s.estimated_occupancy} (SZACUNEK)",
        f"niepewne {s.uncertain}  bokiem {s.sideways_exits}  zawrocenia {s.reversals}",
        label,
    ]
    for i, t in enumerate(lines):
        cv2.putText(canvas, t, (10, 22 + 20 * i), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1)


def finish(pipeline: CountingPipeline, sender: CountEventSender | None, t: float) -> None:
    for e in pipeline.flush(t):
        log("event", **e.to_json())
        if sender:
            sender.enqueue(e)
    if sender:
        log("flush", **sender.flush())
    s = pipeline.counter.stats
    log(
        "summary",
        ins=s.ins,
        outs=s.outs,
        estimatedOccupancy=s.estimated_occupancy,
        uncertain=s.uncertain,
        sidewaysExits=s.sideways_exits,
        reversals=s.reversals,
        lowConfidence=s.low_confidence,
        note="Szacunek — nie identyfikuje osób, nie steruje zamkiem; rozbieżność z partySize to alert dla operatora.",
    )


def make_pipeline(gate: GateGeometry, sender: CountEventSender | None) -> CountingPipeline:
    p = CountingPipeline(gate, CounterConfig())

    def on_event(e):
        log("event", **e.to_json())
        if sender:
            sender.enqueue(e)
            result = sender.flush()
            log("flush", **result)
            if result["rejected"]:
                log("warning", msg_pl="Backend odrzucił zdarzenie (sprawdź token/ID urządzenia/zegar) — nie ponawiamy")

    p.on_event = on_event
    return p


def cmd_replay(args, gate: GateGeometry, sender) -> None:
    names = list(SCENARIOS) if args.scenario == "all" else [args.scenario]
    cv2 = np = None
    if args.show:
        import cv2  # type: ignore
        import numpy as np  # type: ignore
    for name in names:
        if name not in SCENARIOS:
            sys.exit(f"Nieznany scenariusz {name}. Dostępne: {', '.join(SCENARIOS)}")
        log("scenario", name=name, expect=SCENARIOS[name]["expect"], data="SYNTETYCZNE")
        p = make_pipeline(gate, sender)
        fr = frames(SCENARIOS[name])
        for i, dets in enumerate(fr):
            p.process(i / args.fps, dets)
            if args.show:
                canvas = np.zeros((480, 640, 3), np.uint8)
                draw(cv2, np, canvas, gate, p, f"replay: {name} (dane syntetyczne)")
                cv2.imshow("SPORTGRID licznik (replay)", canvas)
                if cv2.waitKey(int(1000 / args.fps)) & 0xFF == ord("q"):
                    return
        finish(p, sender, len(fr) / args.fps)
    if args.show:
        cv2.destroyAllWindows()


def cmd_capture(args, gate: GateGeometry, sender) -> None:
    import cv2  # type: ignore
    import numpy as np  # type: ignore

    from .detector import HogPersonDetector

    source = args.file if args.mode == "video" else args.camera
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        sys.exit(f"Nie można otworzyć źródła: {source}")
    detector = HogPersonDetector()
    p = make_pipeline(gate, sender)
    t0 = time.monotonic()
    frame_no = 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            t = frame_no / args.fps if args.mode == "video" else time.monotonic() - t0
            frame_no += 1
            p.process(t, detector.detect(frame))  # klatka nie jest zapisywana
            if args.show:
                view = cv2.GaussianBlur(frame, (31, 31), 0) if args.blur else frame
                draw(cv2, np, view, gate, p, f"{args.mode} — HOG, szacunek")
                cv2.imshow("SPORTGRID licznik", view)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
    finally:
        cap.release()
        if args.show:
            cv2.destroyAllWindows()
    finish(p, sender, frame_no / args.fps)


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="sportgrid_counter", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", choices=["replay", "video", "live"])
    ap.add_argument("--scenario", default="all")
    ap.add_argument("--file")
    ap.add_argument("--camera", type=int, default=0)
    ap.add_argument("--gate", help="plik JSON z geometrią bramki (domyślnie geometria demo)")
    ap.add_argument("--fps", type=float, default=10.0)
    ap.add_argument("--show", action="store_true", help="podgląd lokalny (nic nie jest zapisywane)")
    ap.add_argument("--blur", action="store_true", help="rozmyj podgląd kamery (pokaz publiczny)")
    ap.add_argument("--send", action="store_true", help="wyślij zdarzenia do backendu")
    ap.add_argument("--spool", default=".spool/events.jsonl")
    args = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # polskie znaki w konsoli Windows
    gate = GateGeometry.from_dict(json.loads(Path(args.gate).read_text(encoding="utf-8")) if args.gate else DEFAULT_GATE)
    sender = build_sender(args)
    if args.mode == "replay":
        cmd_replay(args, gate, sender)
    else:
        if args.mode == "video" and not args.file:
            sys.exit("video wymaga --file")
        cmd_capture(args, gate, sender)


if __name__ == "__main__":
    main()
