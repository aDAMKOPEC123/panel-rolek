# Kontakt wzrokowy w nagraniach z mową (dla scripts/dopasuj-kwestie.mjs): jaki procent klatek fragmentu
# prowadząca patrzy w obiektyw. MediaPipe Face Landmarker (punkty tęczówek 468-477), bez zmiany obrazu.
# Wejście (stdin, JSON): [{"plik": "...", "od": s, "do": s}, ...]
# Wyjście (stdout, ostatnia linia JSON): [{"wzrok": 0-100 albo null (brak twarzy), "klatki": n}, ...] w tej samej kolejności.
# Kryterium: tęczówka w środkowej części oka w poziomie (0,36-0,64 odległości między kącikami) i w pionie
# (0,25-0,75 między powiekami), dla obu oczu. To szacunek do porównania podejść tego samego ujęcia, nie pomiar medyczny.
import json
import os
import sys

import cv2
import numpy as np

MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia", "mediapipe", "face_landmarker.task")
FPS = 3
OCZY = [  # (kącik A, kącik B, powieka górna, powieka dolna, środek tęczówki)
    (33, 133, 159, 145, 468),
    (362, 263, 386, 374, 473),
]


def patrzy(lm):
    for a, b, g, d, t in OCZY:
        ax, bx = lm[a].x, lm[b].x
        szer = bx - ax
        wys = lm[d].y - lm[g].y
        if abs(szer) < 1e-4 or wys < 1e-4:
            return False
        h = (lm[t].x - ax) / szer
        v = (lm[t].y - lm[g].y) / wys
        if not (0.36 <= h <= 0.64 and 0.25 <= v <= 0.75):
            return False
    return True


def main():
    zad = json.loads(sys.stdin.read() or "[]")
    wynik = [{"wzrok": None, "klatki": 0} for _ in zad]
    if not zad or not os.path.exists(MODEL):
        print(json.dumps(wynik))
        return
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    opcje = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.IMAGE,
                                         num_faces=1, min_face_detection_confidence=0.5, min_face_presence_confidence=0.5)
    po_plikach = {}
    for i, z in enumerate(zad):
        po_plikach.setdefault(z["plik"], []).append(i)
    with vision.FaceLandmarker.create_from_options(opcje) as det:
        for plik, idx in po_plikach.items():
            cap = cv2.VideoCapture(plik)
            if not cap.isOpened():
                continue
            fps = cap.get(cv2.CAP_PROP_FPS) or 30
            for i in idx:
                od, do = float(zad[i]["od"]), float(zad[i]["do"])
                tak = jest = 0
                t = od
                while t < do:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, int(t * fps))
                    ok, f = cap.read()
                    t += 1 / FPS
                    if not ok:
                        continue
                    s = 480 / f.shape[1]
                    f = cv2.resize(f, (480, round(f.shape[0] * s)), interpolation=cv2.INTER_AREA)
                    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)))
                    if not r.face_landmarks or len(r.face_landmarks[0]) < 478:
                        continue
                    jest += 1
                    tak += 1 if patrzy(r.face_landmarks[0]) else 0
                wynik[i] = {"wzrok": round(100 * tak / jest) if jest >= 2 else None, "klatki": jest}
            cap.release()
    print(json.dumps(wynik))


if __name__ == "__main__":
    main()
