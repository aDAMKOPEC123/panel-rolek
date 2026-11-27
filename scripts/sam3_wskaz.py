# SAM 3: wskazanie obiektu SŁOWEM zamiast kliknięcia (dla scripts/obiekt.mjs --tekst i scripts/obiekty-auto.mjs).
# Na jednej klatce (chwila t) SAM 3 (Ultralytics SAM3SemanticPredictor) szuka wszystkich wystąpień pojęcia,
# bierze najpewniejsze i zwraca jego środek w pikselach klatki. Śledzenie przez całe ujęcie robi dalej
# SAM 2.1 (scripts/obiekt.py), bo SAM 3 na CPU jest za wolny na każdą klatkę.
# Urządzenie: karta NVIDIA (połowa precyzji) > Apple Silicon > procesor (scripts/sam_urzadzenie.py). Brak pamięci karty =
# model wczytany od nowa na procesorze i to samo zapytanie jeszcze raz. W trybie --wiele zapytania o tę samą klatkę
# (plik + t) dzielą jedną analizę obrazu (SAM 3 liczy cechy klatki raz, potem tylko pojęcia).
# Wagi: narzedzia/sam3/sam3.pt (Meta udostępnia je po prośbie o dostęp na huggingface.co/facebook/sam3).
# Użycie: python sam3_wskaz.py <wideo> <t> "<pojęcie po angielsku>"
#         python sam3_wskaz.py --wiele  (stdin: [{"plik", "t", "pojecie"}, ...], model wczytany raz)
# Wynik (stdout, ostatnia linia JSON): {"x", "y", "box": [x1, y1, x2, y2], "pewnosc", "ile", "pole", "szer", "wys"} albo {"blad": "..."};
#   w trybie --wiele lista takich obiektów w kolejności zapytań. pole = udział ramki w kadrze (0-1).
#   Na stderr: linia „SAM3 urządzenie: …” i czasy.
import json
import os
import sys
import tempfile
import time

from sam_urzadzenie import urzadzenie, za_malo_pamieci  # przed ultralytics (zgodność ze starszym PyTorch)
import cv2

WAGI = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia", "sam3", "sam3.pt")
BRAK_WAG = "Brak wag SAM 3 (narzedzia/sam3/sam3.pt). Poproś o dostęp na huggingface.co/facebook/sam3, pobierz sam3.pt i wrzuć do narzedzia/sam3/."


def klatka(plik, t):
    """Klatka w chwili t. FFmpeg przewija dokładnie i tak samo na każdym systemie (przewijanie OpenCV zależy od wersji
    i systemu: Windows i Mac potrafią dać inną klatkę, a wtedy inny wynik SAM 3). OpenCV tylko awaryjnie."""
    import subprocess
    import numpy as np
    try:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-ss", f"{max(0.0, float(t)):.3f}", "-i", plik, "-frames:v", "1",
                            "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, timeout=120)
        if r.returncode == 0 and r.stdout:
            kl = cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR)
            if kl is not None:
                return kl
    except Exception:
        pass
    cap = cv2.VideoCapture(plik)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    cap.set(cv2.CAP_PROP_POS_FRAMES, int(t * fps))
    ok, kl = cap.read()
    cap.release()
    return kl if ok else None


def ustaw_klatke(pred, plik, t, kat):
    """Wczytuje klatkę do SAM 3 (cechy obrazu liczone raz). Zwraca (w, h) albo None."""
    kl = klatka(plik, t)
    if kl is None:
        return None
    pred.set_image(kl)  # obraz wprost (BGR jak z cv2), bez zapisu do JPG: zero strat kompresji
    return kl.shape[1], kl.shape[0]


def zapytaj(pred, wh, t, pojecie):
    w, h = wh
    wyniki = pred(text=[pojecie])
    r = wyniki[0] if wyniki else None
    if r is None or r.boxes is None or len(r.boxes) == 0:
        return {"blad": f"SAM 3 nie znalazł „{pojecie}” w {t} s. Spróbuj innej chwili albo innego słowa (po angielsku)."}
    conf = r.boxes.conf.float().cpu().numpy()
    i = int(conf.argmax())
    x1, y1, x2, y2 = [float(v) for v in r.boxes.xyxy[i].float().cpu().numpy()]
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    # Środek ramki może wypaść poza obiekt (kształt litery L, pęseta): bierzemy najgłębszy punkt maski = bezpieczny klik.
    if r.masks is not None and len(r.masks.data) > i:
        import numpy as np
        m = r.masks.data[i].float().cpu().numpy() > 0.5
        if m.shape != (h, w):
            m = cv2.resize(m.astype("uint8"), (w, h), interpolation=cv2.INTER_NEAREST) > 0
        dist = cv2.distanceTransform(m.astype("uint8"), cv2.DIST_L2, 5)
        if dist.max() > 0:
            yy, xx = np.unravel_index(int(dist.argmax()), dist.shape)
            cx, cy = float(xx), float(yy)
    pole = max(0.0, (min(x2, w) - max(x1, 0)) * (min(y2, h) - max(y1, 0))) / (w * h)
    return {"x": round(cx), "y": round(cy), "box": [round(x1), round(y1), round(x2), round(y2)], "pewnosc": round(float(conf[i]), 3),
            "ile": int(len(conf)), "pole": round(pole, 4), "szer": w, "wys": h}


def predyktor(dev, half):
    from ultralytics.models.sam import SAM3SemanticPredictor
    return SAM3SemanticPredictor(overrides=dict(conf=0.25, task="segment", mode="predict", model=WAGI, half=half, device=dev,
                                                save=False, verbose=False))


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def main():
    wiele = sys.argv[1] == "--wiele"
    zad = json.loads(sys.stdin.read() or "[]") if wiele else [{"plik": sys.argv[1], "t": float(sys.argv[2]), "pojecie": sys.argv[3].strip()}]
    if not os.path.exists(WAGI):
        print(json.dumps([{"blad": BRAK_WAG} for _ in zad] if wiele else {"blad": BRAK_WAG}, ensure_ascii=False))
        return
    dev, half, opis = urzadzenie()
    log(f"SAM3 urządzenie: {opis}")
    t0 = time.time()
    pred = predyktor(dev, half)
    wynik = [None] * len(zad)
    # zapytania pogrupowane po klatce: jedna analiza obrazu na klatkę
    grupy = {}
    for i, z in enumerate(zad):
        grupy.setdefault((str(z["plik"]), round(float(z["t"]), 3)), []).append(i)
    with tempfile.TemporaryDirectory() as kat:
        for (plik, t), idx in grupy.items():
            for proba in (1, 2):
                try:
                    t1 = time.time()
                    wh = ustaw_klatke(pred, plik, t, kat)
                    for i in idx:
                        if wh is None:
                            wynik[i] = {"blad": f"Nie da się odczytać klatki w {t} s."}
                            continue
                        try:
                            wynik[i] = zapytaj(pred, wh, t, str(zad[i]["pojecie"]).strip())
                        except Exception as e:
                            if za_malo_pamieci(e):
                                raise
                            wynik[i] = {"blad": f"SAM 3: {e}"}
                    log(f"SAM3 klatka {os.path.basename(plik)} {t} s: {len(idx)} pojęć, {time.time() - t1:.1f} s")
                    break
                except Exception as e:  # brak pamięci karty: raz jeszcze na procesorze
                    if proba == 1 and dev != "cpu" and za_malo_pamieci(e):
                        log("SAM3: za mało pamięci karty, przechodzę na procesor")
                        import torch
                        if torch.cuda.is_available():
                            torch.cuda.empty_cache()
                        dev, half = "cpu", False
                        pred = predyktor(dev, half)
                        continue
                    for i in idx:
                        if wynik[i] is None:
                            wynik[i] = {"blad": f"SAM 3: {e}"}
                    break
    for w in wynik:
        if w is not None and "blad" not in w:
            w["urzadzenie"] = dev
    log(f"SAM3 razem {time.time() - t0:.1f} s")
    print(json.dumps(wynik if wiele else wynik[0], ensure_ascii=False))


if __name__ == "__main__":
    main()
