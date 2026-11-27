# Śledzenie płaszczyzny (mata, blat, wkładka, dłoń) dla napisu „położonego” na powierzchni.
# Prostokąt w×h wokół punktu (x, y) w chwili t (piksele 1080x1920), punkty charakterystyczne w poszerzonym obszarze,
# przepływ optyczny Lucas-Kanade klatka po klatce w przód i w tył od t (z kontrolą w przód-w tył), homografia RANSAC
# względem klatki odniesienia, rogi prostokąta przez homografię, wygładzenie średnią z 5 klatek.
# Użycie: python plaszczyzna.py <wideo> <wyjście.json> --x 540 --y 1400 --t 1.0 --od 0 --do 3 --w 700 --h 220
# Wynik: {"x","y","t","w","h","od","do","fps","pewnosc","klatki":[{"t","q":[[x,y]x4],"ok"}]} (rogi: lewy górny, prawy górny, prawy dolny, lewy dolny).
import json
import sys

import cv2
import numpy as np

SK = 0.5  # analiza na 540x960


def arg(n, d=None):
    return float(sys.argv[sys.argv.index(n) + 1]) if n in sys.argv else d


def main():
    plik, wyj = sys.argv[1], sys.argv[2]
    X, Y, T = arg("--x"), arg("--y"), arg("--t", 0.0)
    OD, DO, RW, RH = arg("--od", 0.0), arg("--do"), arg("--w", 700.0), arg("--h", 220.0)
    cap = cv2.VideoCapture(plik)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    DO = min(DO if DO is not None else n / fps, n / fps)
    i0, i1 = int(OD * fps), int(DO * fps)
    cap.set(cv2.CAP_PROP_POS_FRAMES, i0)
    szare = []
    for _ in range(i0, i1):
        ok, f = cap.read()
        if not ok:
            break
        g = cv2.cvtColor(cv2.resize(f, None, fx=SK * 1080 / f.shape[1], fy=SK * 1080 / f.shape[1], interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        szare.append(g)
    cap.release()
    if len(szare) < 2:
        print(json.dumps({"blad": "za mało klatek"}))
        return
    ref = min(len(szare) - 1, max(0, int(round(T * fps)) - i0))
    rog = np.float32([[X - RW / 2, Y - RH / 2], [X + RW / 2, Y - RH / 2], [X + RW / 2, Y + RH / 2], [X - RW / 2, Y + RH / 2]])
    # punkty w poszerzonym obszarze (1,6x), bo sam napis może leżeć na gładkiej części
    m = np.zeros_like(szare[ref])
    x0, y0 = int(max(0, (X - RW * 0.8) * SK)), int(max(0, (Y - RH * 1.2) * SK))
    x1, y1 = int(min(m.shape[1], (X + RW * 0.8) * SK)), int(min(m.shape[0], (Y + RH * 1.2) * SK))
    m[y0:y1, x0:x1] = 255
    p_ref = cv2.goodFeaturesToTrack(szare[ref], maxCorners=300, qualityLevel=0.005, minDistance=5, mask=m)
    if p_ref is None or len(p_ref) < 12:
        print(json.dumps({"blad": "za mało szczegółów na powierzchni (gładka albo rozmyta)"}))
        return
    lk = dict(winSize=(21, 21), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))
    H = [None] * len(szare)
    H[ref] = np.eye(3)
    for krok in (1, -1):
        idx = np.arange(len(p_ref))
        cur = p_ref.copy()
        i = ref
        while 0 <= i + krok < len(szare):
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(szare[i], szare[i + krok], cur, None, **lk)
            back, st2, _ = cv2.calcOpticalFlowPyrLK(szare[i + krok], szare[i], nxt, None, **lk)
            dobre = (st[:, 0] == 1) & (st2[:, 0] == 1) & (np.linalg.norm((back - cur)[:, 0], axis=1) < 1.0)
            cur, idx = nxt[dobre], idx[dobre]
            i += krok
            if len(cur) >= 8:
                h, inl = cv2.findHomography(p_ref[idx], cur, cv2.RANSAC, 2.0)
                H[i] = h if h is not None and inl is not None and inl.sum() >= 8 else None
            if len(cur) < 8:
                break
    # rogi w każdej klatce; brak homografii = ostatnia znana
    q, ost, ok_n = [], None, 0
    for i in range(len(szare)):
        if H[i] is not None:
            ost = cv2.perspectiveTransform((rog * SK).reshape(-1, 1, 2), H[i]).reshape(-1, 2) / SK
            ok_n += 1
        q.append((ost.copy() if ost is not None else None, H[i] is not None))
    pierwszy = next((a for a, _ in q if a is not None), rog)
    q = [(a if a is not None else pierwszy, o) for a, o in q]
    tab = np.array([a for a, _ in q])
    gl = np.array([tab[max(0, i - 2):i + 3].mean(axis=0) for i in range(len(tab))])
    klatki = [{"t": round((i0 + i) / fps, 3), "q": [[round(float(x), 1), round(float(y), 1)] for x, y in gl[i]], "ok": bool(q[i][1])} for i in range(len(gl))]
    d = {"x": X, "y": Y, "t": T, "w": RW, "h": RH, "od": round(i0 / fps, 3), "do": round(i1 / fps, 3), "fps": fps, "pewnosc": round(ok_n / len(szare), 3), "klatki": klatki}
    json.dump(d, open(wyj, "w", encoding="utf8"))
    print(json.dumps({"ok": True, "pewnosc": d["pewnosc"], "klatki": len(klatki)}))


if __name__ == "__main__":
    main()
