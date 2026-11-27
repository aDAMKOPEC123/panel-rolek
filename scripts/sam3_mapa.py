# Mapa przedmiotów (SAM 3): co widać w nagraniu i kiedy. Dla scripts/mapa-przedmiotow.mjs.
# Na każdej klatce z listy SAM 3 liczy cechy obrazu RAZ, potem pyta o każde pojęcie osobno na tych samych cechach
# (szybciej niż jedno zbiorcze zapytanie). Dla każdego wykrycia: najgłębszy punkt maski (bezpieczny
# klik dla SAM 2), ramka, pewność, udział w kadrze. Urządzenie jak w sam3_wskaz.py (karta > Apple > procesor).
# Użycie: python sam3_mapa.py   (stdin: {"zadania": [{"plik", "czasy": [t, ...], "pojecia": ["insole", ...]}], "prog": 0.3})
# Wynik (ostatnia linia stdout): [{"plik", "szer", "wys", "klatki": [{"t", "w": [{"p", "x", "y", "box", "c", "pole"}]}]} | {"blad"}]
# Na stderr: „SAM3 urządzenie: …”, postęp „SAM3 mapa i/n” i „SAM3 razem … s”.
import json
import os
import sys
import time

from sam_urzadzenie import urzadzenie, za_malo_pamieci  # przed ultralytics
import cv2
import numpy as np
from sam3_wskaz import WAGI, BRAK_WAG, klatka, predyktor, log

MAKS_NA_POJECIE = 3


def punkt(maska, w, h, box):
    m = maska > 0.5
    if m.shape != (h, w):
        m = cv2.resize(m.astype("uint8"), (w, h), interpolation=cv2.INTER_NEAREST) > 0
    d = cv2.distanceTransform(m.astype("uint8"), cv2.DIST_L2, 5)
    if d.max() <= 0:
        return round((box[0] + box[2]) / 2), round((box[1] + box[3]) / 2)
    yy, xx = np.unravel_index(int(d.argmax()), d.shape)
    return int(xx), int(yy)


def analizuj(pred, kl, pojecia, prog):
    """Cechy klatki raz, potem każde pojęcie osobnym zapytaniem: 6 osobnych to ok. 0,45 s na karcie, a jedno zbiorcze
    z 6 pojęciami 1,7 s (zmierzone 2026-11-27, te same pewności)."""
    h, w = kl.shape[:2]
    pred.set_image(kl)
    out = []
    for p in pojecia:
        r = pred(text=[p])[0]
        if r is None or r.boxes is None or len(r.boxes) == 0:
            continue
        boxy = r.boxes.xyxy.float().cpu().numpy()
        conf = r.boxes.conf.float().cpu().numpy()
        maski = r.masks.data.float().cpu().numpy() if r.masks is not None else None
        for i in [j for j in np.argsort(-conf) if conf[j] >= prog][:MAKS_NA_POJECIE]:
            x1, y1, x2, y2 = [float(v) for v in boxy[i]]
            x, y = punkt(maski[i], w, h, (x1, y1, x2, y2)) if maski is not None and len(maski) > i else (round((x1 + x2) / 2), round((y1 + y2) / 2))
            pole = max(0.0, (min(x2, w) - max(x1, 0)) * (min(y2, h) - max(y1, 0))) / (w * h)
            out.append({"p": p, "x": x, "y": y, "box": [round(x1), round(y1), round(x2), round(y2)], "c": round(float(conf[i]), 3), "pole": round(pole, 4)})
    return out


def main():
    dane = json.loads(sys.stdin.read() or "{}")
    zad, prog = dane.get("zadania", []), float(dane.get("prog", 0.3))
    if not os.path.exists(WAGI):
        print(json.dumps([{"blad": BRAK_WAG} for _ in zad], ensure_ascii=False))
        return
    dev, half, opis = urzadzenie()
    log(f"SAM3 urządzenie: {opis}")
    t0 = time.time()
    pred = predyktor(dev, half)
    wszystkie = sum(len(z.get("czasy", [])) for z in zad)
    n = 0
    wynik = []
    for z in zad:
        plik, pojecia = str(z["plik"]), [str(p) for p in z.get("pojecia", []) if str(p).strip()]
        rek = {"plik": plik, "klatki": []}
        try:
            for t in z.get("czasy", []):
                n += 1
                ta = time.time()
                kl = klatka(plik, float(t))
                tk = time.time() - ta
                if kl is None:
                    continue
                rek["szer"], rek["wys"] = kl.shape[1], kl.shape[0]
                for proba in (1, 2):
                    try:
                        rek["klatki"].append({"t": round(float(t), 3), "w": analizuj(pred, kl, pojecia, prog)})
                        break
                    except Exception as e:
                        if proba == 1 and dev != "cpu" and za_malo_pamieci(e):
                            log("SAM3: za mało pamięci karty, przechodzę na procesor")
                            import torch
                            if torch.cuda.is_available():
                                torch.cuda.empty_cache()
                            dev, half = "cpu", False
                            pred = predyktor(dev, half)
                            continue
                        raise
                log(f"SAM3 mapa {n}/{wszystkie} klatka {tk:.2f} s, SAM {time.time() - ta - tk:.2f} s")
        except Exception as e:  # zły plik nie psuje reszty
            rek = {"plik": plik, "blad": f"SAM 3: {e}"}
        wynik.append(rek)
    log(f"SAM3 razem {time.time() - t0:.1f} s")
    print(json.dumps(wynik, ensure_ascii=False))


if __name__ == "__main__":
    main()
