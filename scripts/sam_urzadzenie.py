# Wspólne dla SAM 2 i SAM 3 (scripts/obiekt.py, scripts/sam3_wskaz.py): wybór urządzenia i zgodność ze starszym PyTorch.
#   karta NVIDIA (CUDA, domyślnie połowa precyzji: 2-3x szybciej, pewności różnią się o maks. 0,002) > Apple Silicon (MPS) > procesor.
# Nadpisanie: zmienna ROLKI_SAM_URZADZENIE = auto | cuda | mps | cpu (ustawia ją lib.mjs z config.json -> sam.urzadzenie),
# ROLKI_SAM_PRECYZJA = pelna | polowa (config sam.precyzja; tylko CUDA).
# Mac z Intelem ma najwyżej PyTorch 2.2.2 (nowszych wersji na x86_64 macOS nie ma), a kod SAM 3 w Ultralytics używa
# torch.nn.attention.sdpa_kernel i torch.compiler.is_dynamo_compiling (PyTorch 2.3+). Dla 2.2 podstawiamy zamienniki
# o tym samym działaniu (zwykła uwaga SDPA, brak kompilacji). Import tego modułu MUSI być przed importem ultralytics.
# Test: python sam_urzadzenie.py  -> JSON {urzadzenie, half, torch, ...}
import contextlib
import enum
import json
import os
import platform
import sys
import types

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")  # brakujące operacje MPS liczone na procesorze zamiast błędu

import torch  # noqa: E402


def _zgodnosc():
    """Zamienniki API z PyTorch 2.3+ dla starszych wersji (Mac z Intelem)."""
    try:
        from torch.nn.attention import sdpa_kernel  # noqa: F401
    except Exception:
        mod = sys.modules.get("torch.nn.attention")
        if mod is None:
            mod = types.ModuleType("torch.nn.attention")
            sys.modules["torch.nn.attention"] = mod
            torch.nn.attention = mod
        if not hasattr(mod, "SDPBackend"):
            mod.SDPBackend = enum.Enum("SDPBackend", "ERROR MATH FLASH_ATTENTION EFFICIENT_ATTENTION CUDNN_ATTENTION")
        mod.sdpa_kernel = lambda *a, **k: contextlib.nullcontext()
    comp = getattr(torch, "compiler", None)
    if comp is None:
        comp = types.ModuleType("torch.compiler")
        torch.compiler = comp
        sys.modules["torch.compiler"] = comp
    if not hasattr(comp, "is_dynamo_compiling"):
        comp.is_dynamo_compiling = lambda: False
    if not hasattr(comp, "is_compiling"):
        comp.is_compiling = lambda: False


_zgodnosc()


def urzadzenie():
    """(device dla Ultralytics, half, opis). Ultralytics: '0' = pierwsza karta CUDA, 'mps', 'cpu'."""
    chce = (os.environ.get("ROLKI_SAM_URZADZENIE") or "auto").strip().lower()
    cuda = torch.cuda.is_available()
    mps = bool(getattr(torch.backends, "mps", None) and torch.backends.mps.is_available())
    if chce in ("cuda", "auto") and cuda:
        half = (os.environ.get("ROLKI_SAM_PRECYZJA") or "polowa").strip().lower() != "pelna"
        return "0", half, "karta " + torch.cuda.get_device_name(0) + ("" if half else ", pełna precyzja")
    if chce in ("mps", "auto") and mps:
        return "mps", False, "Apple Silicon (MPS)"
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    return "cpu", False, "procesor (" + (platform.processor() or platform.machine()) + ")"


def za_malo_pamieci(e):
    """Czy błąd to brak pamięci karty (wtedy wracamy na procesor)."""
    s = str(e).lower()
    return "out of memory" in s or "cuda error" in s or "mps backend out of memory" in s


if __name__ == "__main__":
    d, half, opis = urzadzenie()
    info = {"urzadzenie": d, "half": half, "opis": opis, "torch": torch.__version__, "python": platform.python_version(),
            "system": f"{platform.system()} {platform.machine()}"}
    if d == "0":
        info["pamiec_gb"] = round(torch.cuda.get_device_properties(0).total_memory / 1024 ** 3, 1)
    try:
        import ultralytics
        info["ultralytics"] = ultralytics.__version__
        from ultralytics.models.sam import SAM3SemanticPredictor  # noqa: F401
        info["sam3"] = True
    except Exception as e:
        info["sam3"] = False
        info["blad"] = str(e)[:300]
    print(json.dumps(info, ensure_ascii=False))
