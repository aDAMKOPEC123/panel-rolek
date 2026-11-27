# Odszumianie mowy modelem AI ClearerVoice MossFormer2_SE_48K (Apache-2.0) dla scripts/normalizuj.mjs.
# Działa w osobnym środowisku narzedzia/clearvoice-env (ma własne numpy i OpenCV, żeby nie psuć MediaPipe).
# Model pobiera się sam przy pierwszym użyciu do narzedzia/clearvoice/checkpoints.
# Użycie: narzedzia/clearvoice-env/Scripts/python scripts/odszum.py <wejście.wav 48 kHz mono> <wyjście.wav>
import os
import sys

# ROLKI_NARZEDZIA = inny folder zamiast narzedzia/ (testy instalatora scripts/instaluj-clearvoice.mjs)
KAT = os.path.join(os.environ.get("ROLKI_NARZEDZIA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia"), "clearvoice")


def main():
    wej, wyj = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    os.makedirs(KAT, exist_ok=True)
    os.chdir(KAT)  # ClearerVoice trzyma modele w ./checkpoints
    from clearvoice import ClearVoice
    cv = ClearVoice(task="speech_enhancement", model_names=["MossFormer2_SE_48K"])
    wynik = cv(input_path=wej, online_write=False)
    cv.write(wynik, output_path=wyj)
    if not os.path.exists(wyj):
        print("Brak pliku wynikowego", file=sys.stderr)
        sys.exit(2)
    # Model wycina szum do cyfrowej ciszy między słowami, co brzmi sztucznie. Domieszka oryginału (domyślnie 8%,
    # ok. -22 dB) zostawia naturalne tło pomieszczenia. Trzeci argument = udział oryginału 0-0,5.
    udzial = min(0.5, max(0.0, float(sys.argv[3]))) if len(sys.argv) > 3 else 0.08
    if udzial > 0:
        import numpy as np
        import soundfile as sf
        czysty, sr = sf.read(wyj, dtype="float32")
        org, sr0 = sf.read(wej, dtype="float32")
        if org.ndim > 1:
            org = org.mean(axis=1)
        if czysty.ndim > 1:
            czysty = czysty.mean(axis=1)
        if sr0 == sr:
            n = min(len(czysty), len(org))
            sf.write(wyj, np.clip(czysty[:n] + udzial * org[:n], -1, 1), sr, subtype="PCM_16")
    print("OK " + wyj)


if __name__ == "__main__":
    main()
