"""Detektor osób: OpenCV HOG + SVM (wbudowany w OpenCV, licencja Apache 2/BSD, bez pobierania modelu).

Lekki, ale niedoskonały (gorzej przy okluzjach, z góry, w słabym świetle) — dlatego wynik to szacunek.
Zwraca wyłącznie prostokąty i pewności; klatka nie jest zapisywana ani przekazywana dalej.
Interfejs jest wymienny (np. inny model o znanej licencji), o ile zwraca list[Detection].
"""
from __future__ import annotations

from .tracker import Detection


class HogPersonDetector:
    def __init__(self, resize_width: int = 480, hit_threshold: float = 0.0):
        import cv2  # import leniwy: logika licznika i testy działają bez OpenCV

        self.cv2 = cv2
        self.hog = cv2.HOGDescriptor()
        self.hog.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
        self.resize_width = resize_width
        self.hit_threshold = hit_threshold

    def detect(self, frame) -> list[Detection]:
        h, w = frame.shape[:2]
        scale = self.resize_width / w if w > self.resize_width else 1.0
        small = self.cv2.resize(frame, (int(w * scale), int(h * scale))) if scale != 1.0 else frame
        rects, weights = self.hog.detectMultiScale(small, hitThreshold=self.hit_threshold, winStride=(8, 8), padding=(8, 8), scale=1.05)
        sh, sw = small.shape[:2]
        out = []
        for (x, y, rw, rh), wgt in zip(rects, weights):
            # wynik SVM → pewność 0..1 (monotoniczne przybliżenie, nie prawdopodobieństwo)
            conf = float(max(0.0, min(1.0, 0.5 + float(wgt) / 4)))
            out.append(Detection(bbox=(x / sw, y / sh, rw / sw, rh / sh), confidence=conf))
        return out
