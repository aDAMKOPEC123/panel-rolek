# Mądre kadrowanie poziomego (albo kwadratowego) nagrania do pionu 9:16 dla scripts/normalizuj.mjs.
# Zamiast cięcia środkiem: na ok. 16 klatkach szuka twarzy (MediaPipe Face Landmarker, ten sam model co twarz.py),
# a gdy twarzy nie ma w co najmniej 40% klatek, bierze środek ruchu (różnice kolejnych klatek). Kadr jest stały
# na całe nagranie (płynną jazdę kamery robi operator kamery w zloz).
# Użycie: python kadr_pion.py <plik wideo>
# Wynik (stdout, JSON): {"x": 0-1 (środek kadru w szerokości obrazu po obrocie), "zrodlo": "twarz"|"ruch"|"srodek",
#   "pewnosc": 0-1, "klatki": n}
import json
import os
import sys

import cv2
import numpy as np

MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia", "mediapipe", "face_landmarker.task")
PROBKI = 16
SZER = 480  # analiza na pomniejszonej klatce


def klatki(plik):
    cap = cv2.VideoCapture(plik)  # OpenCV sam obraca według metadanych telefonu
    if not cap.isOpened():
        return []
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    wynik = []
    for k in range(PROBKI):
        i = int((k + 0.5) / PROBKI * max(n - 2, 1))
        cap.set(cv2.CAP_PROP_POS_FRAMES, i)
        ok, a = cap.read()
        if not ok:
            continue
        # druga klatka ok. 0,2 s dalej do pomiaru ruchu
        cap.set(cv2.CAP_PROP_POS_FRAMES, min(i + max(1, round(fps * 0.2)), n - 1))
        ok2, b = cap.read()
        s = SZER / a.shape[1]
        a = cv2.resize(a, (SZER, round(a.shape[0] * s)), interpolation=cv2.INTER_AREA)
        b = cv2.resize(b, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_AREA) if ok2 else None
        wynik.append((a, b))
    cap.release()
    return wynik


def twarze(probki):
    if not os.path.exists(MODEL):
        return []
    try:
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
    except Exception:
        return []
    opcje = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.IMAGE,
                                         num_faces=3, min_face_detection_confidence=0.4, min_face_presence_confidence=0.4)
    xs = []
    with vision.FaceLandmarker.create_from_options(opcje) as det:
        for a, _ in probki:
            r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(a, cv2.COLOR_BGR2RGB)))
            if not r.face_landmarks:
                continue
            # największa twarz (najszersza) wygrywa
            best = max(r.face_landmarks, key=lambda f: max(p.x for p in f) - min(p.x for p in f))
            xs.append(float(np.mean([p.x for p in best])))
    return xs


def ruch(probki):
    kol = None
    for a, b in probki:
        if b is None:
            continue
        d = cv2.absdiff(cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), cv2.cvtColor(b, cv2.COLOR_BGR2GRAY)).astype(np.float32)
        d[d < 12] = 0  # szum matrycy
        k = d.sum(axis=0)
        kol = k if kol is None else kol + k
    if kol is None or kol.sum() < 1e3:
        return None
    # ruch całej sceny (kamera w ręku) nie wskazuje celu: wymagamy wyraźnego skupienia
    cum = np.cumsum(kol) / kol.sum()
    x = float(np.searchsorted(cum, 0.5) / len(kol))
    rozrzut = float((np.searchsorted(cum, 0.8) - np.searchsorted(cum, 0.2)) / len(kol))
    return x, max(0.0, 1 - rozrzut / 0.6)


def main():
    probki = klatki(sys.argv[1])
    if not probki:
        print(json.dumps({"x": 0.5, "zrodlo": "srodek", "pewnosc": 0, "klatki": 0}))
        return
    xs = twarze(probki)
    if len(xs) >= 0.4 * len(probki):
        x = float(np.median(xs))
        rozrzut = float(np.percentile(xs, 80) - np.percentile(xs, 20)) if len(xs) > 2 else 0
        print(json.dumps({"x": round(x, 4), "zrodlo": "twarz", "pewnosc": round(len(xs) / len(probki) * max(0.3, 1 - rozrzut * 3), 2), "klatki": len(probki)}))
        return
    r = ruch(probki)
    if r and r[1] >= 0.25:
        print(json.dumps({"x": round(r[0], 4), "zrodlo": "ruch", "pewnosc": round(r[1], 2), "klatki": len(probki)}))
        return
    print(json.dumps({"x": 0.5, "zrodlo": "srodek", "pewnosc": 0, "klatki": len(probki)}))


if __name__ == "__main__":
    main()
