# Kontrola obrazu: czy nakładka (napis, scena, ozdoba) zasłania przedmiot akurat wtedy, gdy prowadząca o nim mówi.
# Wywołuje scripts/kontrola-obrazu.mjs na tych samych renderach próbnych co reszta kontroli (4 fps): pełny i czysty.
# Na czystej klatce SAM 3 szuka przedmiotu (pojęcie z mowy), różnica pełny-czysty = mapa nakładek (jak w kontrola_obrazu.py),
# zakryte = część maski przedmiotu pod nakładką. Urządzenie jak w sam3_wskaz.py (karta > Apple > procesor).
# Użycie: python kontrola_przedmiotow_obraz.py <pelny.mp4> <czysty.mp4> <katalog na miniatury>
#   stdin: {"fps": 4, "momenty": [{"t": [1.0, 1.25, ...], "pojecie": "insole", "nazwa": "wkładka", "slowo": "wkładka"}]}
# Wynik (ostatnia linia stdout): {"momenty": [{"slowo", "nazwa", "t0", "widac", "zakryte", "klatka", "obraz"}]}
#   zakryte = mediana z klatek, na których przedmiot widać (pewność >= 0,4); obraz = miniatura najgorszej klatki;
#   sprawdzone = ile klatek obejrzano (problem liczy kontrola-obrazu.mjs tylko, gdy widac >= połowy i >= 2).
import json
import os
import sys

from sam_urzadzenie import urzadzenie  # przed ultralytics
import cv2
import numpy as np
from sam3_wskaz import WAGI, BRAK_WAG, predyktor, log

W, H = 1080, 1920
PROG = 0.4


def wczytaj(p, idx):
    """Klatki o podanych numerach (odczyt po kolei: dokładnie te same klatki w obu renderach)."""
    cap, out, i = cv2.VideoCapture(p), {}, 0
    try:
        while len(out) < len(idx):
            ok, f = cap.read()
            if not ok:
                break
            if i in idx:
                out[i] = cv2.resize(f, (W, H)) if f.shape[:2] != (H, W) else f
            i += 1
    finally:
        cap.release()
    return out


def main():
    pelny, czysty, kat = sys.argv[1:4]
    dane = json.loads(sys.stdin.read() or "{}")
    fps, momenty = float(dane.get("fps", 4)), dane.get("momenty", [])
    if not os.path.exists(WAGI):
        print(json.dumps({"blad": BRAK_WAG}, ensure_ascii=False))
        return
    idx = sorted({int(round(t * fps)) for m in momenty for t in m["t"]})
    A, B = wczytaj(pelny, set(idx)), wczytaj(czysty, set(idx))
    dev, half, opis = urzadzenie()
    log(f"SAM3 urządzenie: {opis}")
    pred = predyktor(dev, half)
    cechy = {}  # klatka -> ustawiona w SAM 3 (ta sama klatka dla kilku pojęć liczona raz)
    wynik = []
    for m in momenty:
        poj, rek = m["pojecie"], {"slowo": m.get("slowo"), "nazwa": m.get("nazwa"), "t0": m["t"][0], "widac": 0, "zakryte": 0.0}
        zak, najg = [], None
        for t in m["t"]:
            i = int(round(t * fps))
            a, b = A.get(i), B.get(i)
            if a is None or b is None:
                continue
            rek["sprawdzone"] = rek.get("sprawdzone", 0) + 1
            if cechy.get("i") != i:
                pred.set_image(b)
                cechy["i"] = i
            r = pred(text=[poj])[0]
            if r is None or r.boxes is None or len(r.boxes) == 0 or r.masks is None:
                continue
            conf = r.boxes.conf.float().cpu().numpy()
            j = int(conf.argmax())
            if conf[j] < PROG:
                continue
            mo = r.masks.data[j].float().cpu().numpy() > 0.5
            if mo.shape != (H, W):
                mo = cv2.resize(mo.astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST).astype(bool)
            if mo.sum() < 400:
                continue
            roz = cv2.absdiff(a, b).max(axis=2)
            M = cv2.morphologyEx((roz > 28).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
            if M.mean() > 0.6:
                continue  # pełnoekranowa plansza: przedmiotu i tak nie widać, to nie ten test
            z = float((M & mo).sum() / mo.sum())
            zak.append(z)
            rek.setdefault("klatki", []).append({"t": t, "c": round(float(conf[j]), 3), "pole": round(float(mo.mean()), 4), "zakryte": round(z, 3), "nakladki": round(float(M.mean()), 3)})
            if najg is None or z > najg[0]:
                najg = (z, t, a, mo, M)
        rek["widac"] = len(zak)
        if zak:
            rek["zakryte"] = round(float(np.median(zak)), 3)
            z, t, a, mo, M = najg
            rek["najgorsza"] = t
            img = cv2.resize(a, (270, 480))
            pod = cv2.resize((mo & M).astype(np.uint8), (270, 480), interpolation=cv2.INTER_NEAREST).astype(bool)
            img[pod] = (img[pod] * 0.4 + np.array([40, 40, 230]) * 0.6).astype(np.uint8)
            ys, xs = np.nonzero(mo)
            cv2.rectangle(img, (int(xs.min()) // 4, int(ys.min()) // 4), (int(xs.max()) // 4, int(ys.max()) // 4), (0, 220, 255), 2)
            nazwa = f"przedmiot_{len(wynik):02d}.jpg"
            cv2.imwrite(os.path.join(kat, nazwa), img, [cv2.IMWRITE_JPEG_QUALITY, 82])
            rek["obraz"] = nazwa
        wynik.append(rek)
    print(json.dumps({"momenty": wynik, "urzadzenie": dev}, ensure_ascii=False))


if __name__ == "__main__":
    main()
