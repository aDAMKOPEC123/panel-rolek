# Kontur wyciętego przedmiotu w każdej klatce (dla obrysu rysowanego na żywo i przejścia przez kształt przedmiotu).
# Wejście: wyciete/<klip>__<id>.webm (VP9 z alfą, z scripts/obiekt.py) i kompozycja/obiekty/<id>.json (od).
# Alfę czyta ffmpeg (alphaextract, 15 fps, 540x960), kontur: największy obszar maski, wygładzony, 64 punkty
# równo po obwodzie od najwyższego punktu, zgodnie z ruchem wskazówek zegara (stała kolejność = płynna animacja).
# Dopisuje do JSON obiektu: "kontury": [{"t": czas klipu, "p": [[x, y], ...] w pikselach 1080x1920} | {"t", "p": null}]
# Użycie: python kontur.py <webm> <json obiektu>
import json
import subprocess
import sys

import cv2
import numpy as np

FPS, KW, KH, N = 15, 540, 960, 64


def punkty_konturu(maska):
    m = cv2.morphologyEx(maska, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    if not cnts:
        return None
    c = max(cnts, key=cv2.contourArea)
    if cv2.contourArea(c) < 80:
        return None
    c = c[:, 0, :].astype(np.float64)
    if cv2.contourArea(c.astype(np.float32), oriented=True) > 0:  # ujednolicony kierunek obiegu
        c = c[::-1]
    k = int(np.argmin(c[:, 1]))  # start w najwyższym punkcie
    c = np.roll(c, -k, axis=0)
    # wygładzenie (średnia krocząca po obwodzie) i równe próbkowanie N punktów po długości
    c = np.vstack([c[-2:], c, c[:2]])
    c = np.array([c[i - 2:i + 3].mean(axis=0) for i in range(2, len(c) - 2)])
    zamk = np.vstack([c, c[:1]])
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(zamk, axis=0).T))]
    cel = np.linspace(0, d[-1], N, endpoint=False)
    x, y = np.interp(cel, d, zamk[:, 0]), np.interp(cel, d, zamk[:, 1])
    sk = 1080 / KW
    return [[round(float(a) * sk, 1), round(float(b) * sk, 1)] for a, b in zip(x, y)]


def main():
    webm, js = sys.argv[1], sys.argv[2]
    d = json.load(open(js, encoding="utf8"))
    od = float(d.get("od", 0))
    cmd = ["ffmpeg", "-v", "error", "-c:v", "libvpx-vp9", "-i", webm, "-vf", f"fps={FPS},alphaextract,scale={KW}:{KH}", "-f", "rawvideo", "-pix_fmt", "gray", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    n = len(raw) // (KW * KH)
    kontury = []
    for i in range(n):
        kl = np.frombuffer(raw, dtype=np.uint8, count=KW * KH, offset=i * KW * KH).reshape(KH, KW)
        kontury.append({"t": round(od + i / FPS, 3), "p": punkty_konturu((kl > 127).astype(np.uint8) * 255)})
    d["kontury"] = kontury
    json.dump(d, open(js, "w", encoding="utf8"))
    ok = sum(1 for k in kontury if k["p"])
    print(f"KONTURY {ok}/{len(kontury)}")


if __name__ == "__main__":
    main()
