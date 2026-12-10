"""Testy licznika na syntetycznych trajektoriach (bez kamery, bez OpenCV). python -m unittest discover -s tests"""
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from sportgrid_counter.counter import CounterConfig
from sportgrid_counter.geometry import GateGeometry, Zone
from sportgrid_counter.pipeline import CountingPipeline
from sportgrid_counter.sender import CountEventSender
from sportgrid_counter.synthetic import DEFAULT_GATE, SCENARIOS, default_gate, frames

FPS = 10


def run(name: str, duplicate_detections: bool = False, cfg: CounterConfig | None = None):
    p = CountingPipeline(default_gate(), cfg)
    events = []
    fr = frames(SCENARIOS[name], duplicate_detections)
    for i, dets in enumerate(fr):
        events += p.process(i / FPS, dets)
    events += p.flush(len(fr) / FPS)
    return events, p.counter.stats


class ScenarioTests(unittest.TestCase):
    def test_all_scenarios_expected_counts(self):
        for name, sc in SCENARIOS.items():
            with self.subTest(name):
                events, _ = run(name)
                got = {"IN": sum(e.direction == "IN" for e in events), "OUT": sum(e.direction == "OUT" for e in events)}
                self.assertEqual(got, sc["expect"])

    def test_duplicate_detections_count_once(self):
        for name in ("walk_in", "two_people_together", "exit_and_reenter"):
            with self.subTest(name):
                events, _ = run(name, duplicate_detections=True)
                self.assertEqual(len(events), sum(SCENARIOS[name]["expect"].values()))

    def test_stats_explain_non_counts(self):
        self.assertEqual(run("queue_sideways_exit")[1].sideways_exits, 1)
        self.assertEqual(run("reversal")[1].reversals, 1)
        self.assertEqual(run("lost_in_corridor")[1].lost_in_corridor, 1)
        self.assertEqual(run("long_occlusion_mid_transit")[1].lost_in_corridor, 1)
        self.assertEqual(run("hesitate_on_line")[1].ins, 0)

    def test_counter_does_not_grow_per_frame_while_standing_inside(self):
        gate = default_gate()
        p = CountingPipeline(gate)
        from sportgrid_counter.synthetic import det_at, path

        pts = path([(0.5, 0.92), (0.5, 0.6), (0.5, 0.3)]) + [(0.5, 0.3)] * 50  # wchodzi i stoi
        n = 0
        for i, (x, y) in enumerate(pts):
            n += len(p.process(i / FPS, [det_at(x, y)]))
        self.assertEqual(n, 1)

    def test_short_occlusion_lowers_confidence(self):
        clean, _ = run("walk_in")
        occluded, _ = run("short_occlusion_mid_transit")
        self.assertLess(occluded[0].confidence, clean[0].confidence)

    def test_low_confidence_is_reported_as_estimate_not_dropped(self):
        events, stats = run("low_confidence_walk_in")
        self.assertEqual(len(events), 1)
        self.assertLess(events[0].confidence, 0.5)
        self.assertEqual(stats.low_confidence, 1)

    def test_transit_timeout(self):
        events, stats = run("walk_in", cfg=CounterConfig(max_transit_s=0.1))
        self.assertEqual(events, [])
        self.assertEqual(stats.timeouts, 1)

    def test_estimated_occupancy_never_negative(self):
        _, stats = run("walk_out")
        self.assertEqual(stats.estimated_occupancy, 0)

    def test_event_shape_and_unique_ids(self):
        events, _ = run("two_people_together")
        self.assertEqual(len({e.eventId for e in events}), 2)
        for e in events:
            body = e.to_json()
            self.assertEqual(set(body), {"eventId", "observedAt", "direction", "confidence"})  # nic więcej (anonimowość)
            self.assertTrue(8 <= len(e.eventId) <= 100)
            self.assertTrue(e.observedAt.endswith("Z"))
            datetime.fromisoformat(e.observedAt.replace("Z", "+00:00"))
            self.assertTrue(0 <= e.confidence <= 1)

    def test_injected_wall_clock(self):
        fixed = datetime(2026, 12, 11, 17, 0, tzinfo=timezone.utc)
        p = CountingPipeline(default_gate(), wall_clock=lambda: fixed)
        ev = []
        for i, dets in enumerate(frames(SCENARIOS["walk_in"])):
            ev += p.process(i / FPS, dets)
        self.assertEqual(ev[0].observedAt, "2026-12-11T17:00:00.000Z")


class GeometryTests(unittest.TestCase):
    def test_zones(self):
        g = default_gate()
        self.assertEqual(g.zone((0.5, 0.9)), Zone.OUTSIDE)
        self.assertEqual(g.zone((0.5, 0.6)), Zone.CORRIDOR)
        self.assertEqual(g.zone((0.5, 0.3)), Zone.INSIDE)
        self.assertEqual(g.zone((0.9, 0.6)), Zone.SIDE)
        self.assertEqual(g.zone((0.5, 0.755)), Zone.ON_LINE)
        self.assertEqual(g.zone((0.99, 0.5)), Zone.OUT_OF_ROI)

    def test_orientation_independent_of_line_point_order(self):
        d = dict(DEFAULT_GATE, lineA=list(reversed(DEFAULT_GATE["lineA"])), lineB=list(reversed(DEFAULT_GATE["lineB"])))
        g = GateGeometry.from_dict(d)
        self.assertEqual(g.zone((0.5, 0.9)), Zone.OUTSIDE)
        self.assertEqual(g.zone((0.5, 0.3)), Zone.INSIDE)

    def test_invalid_config_rejected(self):
        with self.assertRaises(ValueError):
            GateGeometry.from_dict(dict(DEFAULT_GATE, roi=[[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]]))


class SenderTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.spool = Path(self.dir.name) / "spool.jsonl"

    def tearDown(self):
        self.dir.cleanup()

    def _events(self, n=3):
        events, _ = run("two_people_together")
        events += run("walk_in")[0]
        return events[:n]

    def test_https_required_outside_localhost(self):
        with self.assertRaises(ValueError):
            CountEventSender("http://192.168.1.10:3000", "dev-pool-01-counter", "t", self.spool)
        CountEventSender("http://localhost:3000", "dev-pool-01-counter", "t", self.spool)

    def test_offline_spool_then_flush_in_order(self):
        calls = []
        online = {"up": False}

        def opener(url, data, headers):
            if not online["up"]:
                return -1
            calls.append(json.loads(data))
            return 200

        s = CountEventSender("http://localhost:3000", "dev-pool-01-counter", "secret-token", self.spool, opener=opener)
        evs = self._events(3)
        for e in evs:
            s.enqueue(e)
        self.assertEqual(s.flush(), {"sent": 0, "rejected": 0, "pending": 3})
        online["up"] = True
        self.assertEqual(s.flush(), {"sent": 3, "rejected": 0, "pending": 0})
        self.assertEqual([c["eventId"] for c in calls], [e.eventId for e in evs])
        self.assertEqual(s.flush(), {"sent": 0, "rejected": 0, "pending": 0})

    def test_token_not_in_repr_and_sent_as_bearer(self):
        seen = {}

        def opener(url, data, headers):
            seen.update(headers)
            return 200

        s = CountEventSender("http://localhost:3000", "dev-pool-01-counter", "secret-token", self.spool, opener=opener)
        self.assertNotIn("secret-token", repr(s))
        s.enqueue(self._events(1)[0])
        s.flush()
        self.assertEqual(seen["Authorization"], "Bearer secret-token")

    def test_definitive_4xx_dropped_5xx_kept(self):
        codes = iter([422, 503])
        s = CountEventSender("http://localhost:3000", "d", "t", self.spool, opener=lambda *a: next(codes))
        for e in self._events(2):
            s.enqueue(e)
        self.assertEqual(s.flush(), {"sent": 0, "rejected": 1, "pending": 1})


if __name__ == "__main__":
    unittest.main()
