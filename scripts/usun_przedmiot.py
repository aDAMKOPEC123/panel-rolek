# Usuwanie przedmiotu z kadru (butelka, kabel, chusteczki) dla scripts/usun-przedmiot.mjs.
# Maski: SAM 2 (scripts/obiekt.py --tylko-maski, plik .npz). Zamalowanie: LaMa (Apache-2.0, narzedzia/lama/lama_fp32.onnx,
# onnxruntime), bez modelu OpenCV inpaint (Telea).
#   python usun_przedmiot.py <wideo 1080x1920> <maski.npz> <wyjście.mp4> <wyjście.json> [--metoda auto|plansza|klatki]
# Ujęcie ze statywu (kamera stoi): „plansza” = dla każdego piksela mediana z klatek, w których przedmiot go nie zasłania,
#   reszta (miejsca zasłonięte zawsze) zamalowana raz przez LaMa; ta sama plansza wklejana w każdą klatkę = bez migotania.
# Kamera z ręki: „klatki” = LaMa w każdej klatce osobno (wycinek wokół maski), może lekko „oddychać”.
# Wynik: wideo bez dźwięku (dźwięk dokleja usun-przedmiot.mjs), JSON {metoda, statyw, ruch_kamery, klatek, zamalowane, model}.
import json
import os
import subprocess
import sys

import cv2
import numpy as np

KAT = os.environ.get("ROLKI_NARZEDZIA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia")
MODEL = os.path.join(KAT, "lama", "lama_fp32.onnx")
POSZERZ = 21  # px: maska SAM nie łapie cienia i miękkiej krawędzi przedmiotu
MIEKKO = 6  # px: rozmycie brzegu wklejki
STATYW_PX = 1.5  # przesunięcie kadru między klatkami (95. percentyl) poniżej = statyw
STATYW_DRYF = 6.0  # i łączny dryf poniżej tylu pikseli
PROBKI = 60  # klatek do mediany planszy


def arg(n, d):
    if n in sys.argv:
        i = sys.argv.index(n)
        v = sys.argv[i + 1]
        del sys.argv[i:i + 2]
        return v
    return d


class Zamalowanie:
    """LaMa przez onnxruntime albo OpenCV, gdy modelu nie ma."""

    def __init__(self):
        self.sesja = None
        if os.path.exists(MODEL):
            try:
                import onnxruntime as ort
                self.sesja = ort.InferenceSession(MODEL, providers=["CPUExecutionProvider"])
            except Exception as e:  # brak onnxruntime albo uszkodzony plik
                print(f"LaMa nie działa ({e}), zamalowuję OpenCV", file=sys.stderr, flush=True)
        self.nazwa = "lama" if self.sesja else "opencv"

    def __call__(self, obraz, maska):
        """obraz BGR uint8, maska uint8 0/1 tego samego rozmiaru -> obraz z zamalowanymi miejscami maski."""
        ys, xs = np.nonzero(maska)
        if not len(ys):
            return obraz
        h, w = maska.shape
        # kwadratowy wycinek z kontekstem: 2x ramka maski, co najmniej 256 px
        cy, cx = (ys.min() + ys.max()) / 2, (xs.min() + xs.max()) / 2
        bok = int(min(max(h, w), max(256, 2.0 * max(ys.max() - ys.min(), xs.max() - xs.min()) + 64)))
        y0 = int(np.clip(cy - bok / 2, 0, max(0, h - bok)))
        x0 = int(np.clip(cx - bok / 2, 0, max(0, w - bok)))
        y1, x1 = min(h, y0 + bok), min(w, x0 + bok)
        wyc, mw = obraz[y0:y1, x0:x1], maska[y0:y1, x0:x1]
        if self.sesja:
            im = cv2.resize(wyc, (512, 512), interpolation=cv2.INTER_AREA)
            mm = (cv2.resize(mw * 255, (512, 512), interpolation=cv2.INTER_NEAREST) > 127).astype(np.float32)
            we = cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(np.float32).transpose(2, 0, 1)[None] / 255.0
            out = self.sesja.run(None, {"image": we * (1 - mm[None, None]), "mask": mm[None, None]})[0][0]
            out = cv2.cvtColor(np.clip(out.transpose(1, 2, 0), 0, 255).astype(np.uint8), cv2.COLOR_RGB2BGR)
            out = cv2.resize(out, (x1 - x0, y1 - y0), interpolation=cv2.INTER_CUBIC)
        else:
            out = cv2.inpaint(wyc, mw * 255, 5, cv2.INPAINT_TELEA)
        wynik = obraz.copy()
        sel = mw.astype(bool)
        wynik[y0:y1, x0:x1][sel] = out[sel]
        return wynik


def ruch_kamery(sciezka, od_kl, do_kl, maski):
    """Przesunięcie kadru między kolejnymi klatkami (px pełnej rozdzielczości), poza przedmiotem."""
    cap = cv2.VideoCapture(sciezka)
    cap.set(cv2.CAP_PROP_POS_FRAMES, od_kl)
    prev, przes, sk = None, [], 4
    okno = None
    for i in range(do_kl - od_kl):
        ok, f = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(cv2.resize(f, (f.shape[1] // sk, f.shape[0] // sk), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY).astype(np.float32)
        m = cv2.resize(maski(i), (g.shape[1], g.shape[0]), interpolation=cv2.INTER_NEAREST)
        g = np.where(m > 0, g.mean(), g)  # przedmiot (i ręka, która go rusza) nie udaje ruchu kamery
        if okno is None:
            okno = cv2.createHanningWindow((g.shape[1], g.shape[0]), cv2.CV_32F)
        if prev is not None:
            (dx, dy), _ = cv2.phaseCorrelate(prev, g, okno)
            przes.append((dx * sk, dy * sk))
        prev = g
    cap.release()
    if not przes:
        return 0.0, 0.0
    p = np.array(przes)
    mag = np.hypot(p[:, 0], p[:, 1])
    return float(np.percentile(mag, 95)), float(np.hypot(*p.sum(0)))


def main():
    metoda = arg("--metoda", "auto")
    wej, npz, wyj, wyj_json = sys.argv[1:5]
    d = np.load(npz)
    W, H, od = int(d["w"]), int(d["h"]), float(d["od"])
    pak, puste = d["maski"], set(int(i) for i in d["puste"])
    n_mask = len(pak)
    jadro = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * POSZERZ + 1, 2 * POSZERZ + 1))

    def maska(i):
        if i < 0 or i >= n_mask or i in puste:
            return np.zeros((H, W), np.uint8)
        m = np.unpackbits(pak[i], count=H * W).reshape(H, W)
        return cv2.dilate(m, jadro)

    cap = cv2.VideoCapture(wej)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    cap.release()
    od_kl = int(round(od * fps))
    do_kl = min(n, od_kl + n_mask)
    p95, dryf = ruch_kamery(wej, od_kl, do_kl, maska)
    statyw = p95 < STATYW_PX and dryf < STATYW_DRYF
    if metoda == "auto":
        metoda = "plansza" if statyw else "klatki"
    zam = Zamalowanie()
    print(f"usun_przedmiot: {metoda}, ruch kamery {p95:.2f} px (dryf {dryf:.1f}), zamalowanie {zam.nazwa}", file=sys.stderr, flush=True)

    plansza = None
    if metoda == "plansza":
        # ramka wszystkich masek + margines: tylko tam liczymy medianę (mało pamięci)
        suma = np.zeros((H, W), np.uint8)
        for i in range(n_mask):
            suma |= maska(i)
        ys, xs = np.nonzero(suma)
        if len(ys):
            y0, y1 = max(0, ys.min() - 40), min(H, ys.max() + 41)
            x0, x1 = max(0, xs.min() - 40), min(W, xs.max() + 41)
            idx = sorted(set(np.linspace(0, n_mask - 1, min(PROBKI, n_mask)).astype(int)))
            cap = cv2.VideoCapture(wej)
            cap.set(cv2.CAP_PROP_POS_FRAMES, od_kl)
            wyc, msk, pierwsza = [], [], None
            for i in range(n_mask):
                ok, f = cap.read()
                if not ok:
                    break
                if pierwsza is None:
                    pierwsza = f.copy()
                if i in idx:
                    wyc.append(f[y0:y1, x0:x1].astype(np.float32))
                    msk.append(maska(i)[y0:y1, x0:x1].astype(bool))
            cap.release()
            st = np.stack(wyc)
            ms = np.stack(msk)
            st[ms] = np.nan
            with np.errstate(all="ignore"):
                med = np.nanmedian(st, axis=0)
            dziury = np.isnan(med[..., 0])
            ref = pierwsza.copy()
            obszar = ref[y0:y1, x0:x1]
            znane = ~dziury
            obszar[znane] = np.clip(med[znane], 0, 255).astype(np.uint8)
            ref[y0:y1, x0:x1] = obszar
            if dziury.any():
                md = np.zeros((H, W), np.uint8)
                md[y0:y1, x0:x1] = dziury.astype(np.uint8)
                ref = zam(ref, cv2.dilate(md, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))))
            plansza = ref

    proc = subprocess.Popen(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
                             "-r", f"{fps:.5f}", "-i", "-", "-an", "-c:v", "libx264", "-preset", "medium", "-crf", "17",
                             "-pix_fmt", "yuv420p", "-g", "30", "-movflags", "+faststart", wyj], stdin=subprocess.PIPE)
    cap = cv2.VideoCapture(wej)
    zamalowane, k = 0, 0
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if f.shape[:2] != (H, W):
            f = cv2.resize(f, (W, H))
        i = k - od_kl
        m = maska(i) if 0 <= i < n_mask else None
        if m is not None and m.any():
            if plansza is not None:
                nowa = plansza
            else:
                nowa = zam(f, m)
            # pełna wklejka w środku maski, miękkie przejście na zewnątrz brzegu
            a = np.maximum(cv2.GaussianBlur(m.astype(np.float32), (0, 0), MIEKKO), m.astype(np.float32))[..., None]
            f = (f * (1 - a) + nowa * a).astype(np.uint8)
            zamalowane += 1
        proc.stdin.write(f.tobytes())
        k += 1
        if k % 30 == 0:
            print(f"klatka {k}/{n}", file=sys.stderr, flush=True)
    cap.release()
    proc.stdin.close()
    if proc.wait():
        raise SystemExit("ffmpeg: kodowanie się nie udało")
    wynik = {"metoda": metoda, "statyw": statyw, "ruch_kamery": round(p95, 2), "dryf": round(dryf, 1), "klatek": k,
             "zamalowane": zamalowane, "model": zam.nazwa}
    with open(wyj_json, "w", encoding="utf-8") as fh:
        json.dump(wynik, fh)
    print(json.dumps(wynik))


if __name__ == "__main__":
    main()
