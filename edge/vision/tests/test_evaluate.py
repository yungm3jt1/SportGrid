"""Testy logiki oceny (dopasowanie zdarzeń do adnotacji) — bez nagrania i bez OpenCV."""
import unittest

from sportgrid_counter.counter import CounterStats
from sportgrid_counter.evaluate import match, score


class EvaluateTests(unittest.TestCase):
    def test_match_within_tolerance_same_direction_only(self):
        pred = [{"t": 3.0, "direction": "IN"}, {"t": 10.0, "direction": "IN"}]
        truth = [{"t": 3.5, "direction": "IN"}, {"t": 6.0, "direction": "IN"}]
        m = match(pred, truth)
        self.assertEqual((m["tp"], m["fp"], m["fn"]), (1, 1, 1))

    def test_each_prediction_matches_at_most_one_truth(self):
        pred = [{"t": 5.0, "direction": "IN"}]
        truth = [{"t": 4.8, "direction": "IN"}, {"t": 5.2, "direction": "IN"}]
        m = match(pred, truth)
        self.assertEqual((m["tp"], m["fn"]), (1, 1))

    def test_score_tags_and_non_crossings(self):
        truth = {
            "crossings": [
                {"t": 2.0, "direction": "IN", "tags": ["close_pair"]},
                {"t": 2.3, "direction": "IN", "tags": ["close_pair"]},
                {"t": 8.0, "direction": "OUT", "tags": ["occlusion"]},
            ],
            "nonCrossings": [{"t": 12.0, "type": "SIDEWAYS_EXIT"}, {"t": 15.0, "type": "REVERSAL"}],
        }
        pred = [
            {"t": 2.1, "direction": "IN"},  # tylko jedna z pary wykryta
            {"t": 8.4, "direction": "OUT"},
            {"t": 15.2, "direction": "IN"},  # fałszywe zliczenie przy zawróceniu
        ]
        s = score(pred, truth, CounterStats(lost_in_corridor=2))
        self.assertEqual(s["IN"]["correct"], 1)
        self.assertEqual(s["IN"]["missed"], 1)
        self.assertEqual(s["IN"]["falsePositives"], 1)
        self.assertEqual(s["OUT"]["recall"], 1.0)
        self.assertEqual(s["tag_close_pair"], {"truth": 2, "correct": 1})
        self.assertEqual(s["tag_occlusion"], {"truth": 1, "correct": 1})
        self.assertEqual(s["SIDEWAYS_EXIT"], {"truth": 1, "correctlyNotCounted": 1})
        self.assertEqual(s["REVERSAL"], {"truth": 1, "correctlyNotCounted": 0})
        self.assertEqual(s["uncertainTracks"], 2)


if __name__ == "__main__":
    unittest.main()
