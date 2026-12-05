# Rozdzielanie dźwięku nagrania na ścieżki modelem Demucs htdemucs (MIT) dla scripts/rozdziel-dzwiek.mjs.
# Działa w środowisku narzedzia/clearvoice-env (PyTorch już tam jest; instalator: scripts/instaluj-demucs.mjs).
# Model pobiera się sam przy pierwszym użyciu do narzedzia/demucs (TORCH_HOME), ok. 80 MB.
# Użycie: python scripts/rozdziel.py <wejście.wav 44,1 kHz> <katalog wyjścia>
# Zapisuje: glos.wav (stereo, jak wejście), rytm.wav (perkusja + bas, mono), reszta.wav (reszta muzyki i tło, mono).
import os
import sys

KAT = os.path.join(os.environ.get("ROLKI_NARZEDZIA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "narzedzia"), "demucs")


def main():
    wej, wyj = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2])
    os.makedirs(KAT, exist_ok=True)
    os.makedirs(wyj, exist_ok=True)
    os.environ["TORCH_HOME"] = KAT  # model w narzedzia/demucs/hub/checkpoints, nie w profilu użytkownika
    import numpy as np
    import soundfile as sf
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    torch.set_num_threads(max(1, (os.cpu_count() or 2) - 1))
    model = get_model("htdemucs")
    model.eval()
    dane, sr = sf.read(wej, dtype="float32", always_2d=True)
    if sr != model.samplerate:
        print(f"Zła częstotliwość {sr}, model chce {model.samplerate}", file=sys.stderr)
        sys.exit(2)
    if dane.shape[1] == 1:
        dane = np.repeat(dane, 2, axis=1)
    wav = torch.from_numpy(dane[:, :2].T.copy())
    ref = wav.mean(0)
    sr_, od = ref.mean(), ref.std() + 1e-8
    with torch.no_grad():
        zr = apply_model(model, ((wav - sr_) / od)[None], device="cpu", split=True, overlap=0.25, progress=False)[0]
    zr = zr * od + sr_
    nazwy = list(model.sources)  # ["drums", "bass", "other", "vocals"]
    s = {n: zr[i].numpy() for i, n in enumerate(nazwy)}
    sf.write(os.path.join(wyj, "glos.wav"), np.clip(s["vocals"].T, -1, 1), sr, subtype="PCM_16")
    sf.write(os.path.join(wyj, "rytm.wav"), np.clip((s["drums"] + s["bass"]).mean(0), -1, 1), sr, subtype="PCM_16")
    sf.write(os.path.join(wyj, "reszta.wav"), np.clip(s["other"].mean(0), -1, 1), sr, subtype="PCM_16")
    print("OK " + wyj)


if __name__ == "__main__":
    main()
