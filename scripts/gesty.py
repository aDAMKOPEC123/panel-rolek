# Gesty dłoni w nagraniu (dla scripts/gesty-auto.mjs): wskazanie palcem, machnięcie dłonią, pstryknięcie.
# Dłonie: MediaPipe Hand Landmarker (narzedzia/mediapipe/hand_landmarker.task), 15 klatek/s, do 2 dłoni.
#   wskazanie = palec wskazujący wyprostowany, środkowy/serdeczny/mały zgięte, przez >= 0,5 s; punkty czubka palca
#   machniecie = nadgarstek przesuwa się w poziomie szybciej niż 1,1 szerokości kadru/s przez >= 2 klatki
#   pstryk = krótki, jasny trzask w dźwięku (skok > 16 dB nad tłem, środek widma > 2,5 kHz, gaśnie w 80 ms) przy widocznej dłoni
# Użycie: python gesty.py <wideo> <wyjście.json>
# Wynik: {"src", "fps", "dlonie": klatki z dłonią, "gesty": [{"typ", "t0", "t1", "kierunek"?, "punkty"?: [{"t","x","y"}]}]}
import json
import os
import subprocess
import sys

import cv2
import numpy as np

MODEL = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia", "mediapipe", "hand_landmarker.task")
FPS = 15
PALCE = {"wsk": (8, 6), "srod": (12, 10), "serd": (16, 14), "maly": (20, 18)}


def prosty(lm, palec):
    tip, pip = PALCE[palec]
    d = lambda i: np.hypot(lm[i].x - lm[0].x, lm[i].y - lm[0].y)
    return d(tip) > d(pip) * 1.15


def dlonie(plik):
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    opcje = vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=MODEL), running_mode=vision.RunningMode.VIDEO, num_hands=2,
                                         min_hand_detection_confidence=0.5, min_hand_presence_confidence=0.5, min_tracking_confidence=0.5)
    cap = cv2.VideoCapture(plik)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    krok = max(1, round(fps / FPS))
    wynik, i = [], 0
    with vision.HandLandmarker.create_from_options(opcje) as det:
        while True:
            ok, f = cap.read()
            if not ok:
                break
            if i % krok == 0:
                t = i / fps
                s = 480 / f.shape[1]
                g = cv2.cvtColor(cv2.resize(f, (480, round(f.shape[0] * s))), cv2.COLOR_BGR2RGB)
                r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=g), int(t * 1000))
                wynik.append((t, r.hand_landmarks or []))
            i += 1
    cap.release()
    return wynik


def odcinki(flagi, min_dl, przerwa=1):
    out, start, luka = [], None, 0
    for k, f in enumerate(flagi + [False]):
        if f:
            start = k if start is None else start
            luka = 0
        elif start is not None:
            luka += 1
            if luka > przerwa or k == len(flagi):
                koniec = k - luka
                if koniec - start + 1 >= min_dl:
                    out.append((start, koniec))
                start, luka = None, 0
    return out


def pstryki(plik, czasy_dloni):
    a = subprocess.run(["ffmpeg", "-v", "error", "-i", plik, "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True).stdout
    if len(a) < 3200:
        return []
    x = np.frombuffer(a, dtype=np.int16).astype(np.float32) / 32768
    okno = 160  # 10 ms
    n = len(x) // okno
    ramki = x[: n * okno].reshape(n, okno)
    db = 10 * np.log10((ramki ** 2).mean(axis=1) + 1e-10)
    widmo = np.abs(np.fft.rfft(ramki * np.hanning(okno), axis=1))
    fr = np.fft.rfftfreq(okno, 1 / 16000)
    centr = (widmo * fr).sum(axis=1) / (widmo.sum(axis=1) + 1e-9)
    out = []
    for k in range(15, n - 8):
        tlo = np.median(db[k - 15:k])
        if db[k] - tlo > 16 and centr[k] > 2500 and db[k + 8] < db[k] - 10:
            t = k * 0.01
            if (not out or t - out[-1] > 0.4) and any(abs(t - c) < 0.3 for c in czasy_dloni):
                out.append(round(t, 2))
    return out


def main():
    plik, wyj = sys.argv[1], sys.argv[2]
    if not os.path.exists(MODEL):
        print(json.dumps({"blad": "Brak modelu narzedzia/mediapipe/hand_landmarker.task"}))
        return
    kl = dlonie(plik)
    gesty = []
    # wskazanie: dowolna dłoń, która wskazuje (pierwsza taka w klatce)
    wsk = []
    for t, hs in kl:
        p = next((h for h in hs if prosty(h, "wsk") and not prosty(h, "srod") and not prosty(h, "serd") and not prosty(h, "maly")), None)
        wsk.append((t, p))
    for a, b in odcinki([p is not None for _, p in wsk], min_dl=int(0.5 * FPS)):
        pkt = [{"t": round(wsk[k][0], 3), "x": round(wsk[k][1][8].x * 1080, 1), "y": round(wsk[k][1][8].y * 1920, 1)} for k in range(a, b + 1) if wsk[k][1] is not None]
        gesty.append({"typ": "wskazanie", "t0": round(wsk[a][0], 3), "t1": round(wsk[b][0], 3), "punkty": pkt})
    # machnięcie: nadgarstek pierwszej dłoni, prędkość pozioma
    nad = [(t, hs[0][0].x if hs else None) for t, hs in kl]
    v = [0.0] + [((nad[k][1] - nad[k - 1][1]) / (nad[k][0] - nad[k - 1][0])) if nad[k][1] is not None and nad[k - 1][1] is not None else 0.0 for k in range(1, len(nad))]
    for a, b in odcinki([abs(x) > 1.1 for x in v], min_dl=2, przerwa=0):
        kier = "prawo" if sum(v[a:b + 1]) > 0 else "lewo"
        if gesty and gesty[-1]["typ"] == "machniecie" and nad[a][0] - gesty[-1]["t1"] < 0.3:
            gesty[-1]["t1"] = round(nad[b][0], 3)
            continue
        gesty.append({"typ": "machniecie", "t0": round(nad[a][0], 3), "t1": round(nad[b][0], 3), "kierunek": kier})
    for t in pstryki(plik, [t for t, hs in kl if hs]):
        gesty.append({"typ": "pstryk", "t0": t, "t1": t})
    gesty.sort(key=lambda g: g["t0"])
    json.dump({"src": plik, "fps": FPS, "dlonie": sum(1 for _, hs in kl if hs), "klatki": len(kl), "gesty": gesty}, open(wyj, "w", encoding="utf8"))
    print(json.dumps({"ok": True, "dlonie": sum(1 for _, hs in kl if hs), "klatki": len(kl), "gesty": [(g["typ"], g["t0"]) for g in gesty]}))


if __name__ == "__main__":
    main()
