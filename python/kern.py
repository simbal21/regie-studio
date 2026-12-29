"""Compute core: recomputes a crop of space and time with LTX. Everything else stays as it is.

Editing, extending, morphing, faces and upscaling are the same operation with a different crop,
a different release (what may change) and a different starting point (how far it may move away from the old).
"""

import math
import os
import subprocess
from dataclasses import dataclass, field, replace
from pathlib import Path

import numpy as np

import regionen
import speicher

os.environ.setdefault("LTX2_COMPUTE_DTYPE", "float16")  # clearly faster than bfloat16 on the M4
WURZEL = Path(__file__).resolve().parent.parent
MODELL = WURZEL / "modelle"
VOLL = [1.0, 0.99375, 0.9875, 0.98125, 0.975, 0.909375, 0.725, 0.421875, 0.0]  # schedule of the distilled model
# starting point: 1.0 invents anew, 0.975 keeps only where roughly something is, 0.909 keeps the arrangement, 0.725 the shapes, 0.42 only the surface is left
AB = {"neu": VOLL, "grob": VOLL[4:], "stark": VOLL[5:], "entwurf": [1.0, 0.98125, 0.909375, 0.725, 0.421875, 0.0], "kurz": [0.725, 0.0], "mittel": VOLL[6:], "leicht": VOLL[7:]}
# two stages: (schedule at half size, schedule at full size). vorlage: the start is the coloured engine video.
# from 0.98 on the model invents the place, from 0.73 on inaccurate references remain as a 3D image, 0.91 looks filmed and keeps the layout
ZWEI = {"neu": ("neu", "stark"), "bewegt": ("entwurf", "mittel"), "schnell": ("entwurf", "kurz"), "vorlage": ("stark", "kurz")}
# the versions of LTX, the same depth control for all. text: own text model, None means it lies in the model's folder. text_gb: this much it occupies while encoding
# rauscht: LTX-2.5 is trained to get some new noise after every step (Ancestral Euler, as also in the official ComfyUI workflow with depth control), 2.3 is not
LTX = {
    "ltx": {"name": "LTX-2.3 q8 distilled 1.1 + Union-Control", "lizenz": "LTX-2 Community", "ordner": "ltx-2.3-q8", "text": "gemma-3-12b-4bit", "text_gb": 8, "rauscht": False},
    "ltx25": {"name": "LTX-2.5 q8 distilled + Union-Control (from 2.3)", "lizenz": "LTX-2.x Community", "ordner": "ltx-2.5-q8", "text": None, "text_gb": 16, "rauscht": True},
}
GROSS = 600  # latent cells per frame. Above this, decoding needs so much that all other models make way


# ---------- Pixels, testable without a model ----------

def lies_video(datei):
    p = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate", "-of", "csv=p=0", str(datei)], check=True, capture_output=True, text=True).stdout.strip().split(",")
    b, h = int(p[0]), int(p[1])
    z, n = p[2].split("/")
    roh = subprocess.run(["ffmpeg", "-v", "error", "-i", str(datei), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], check=True, capture_output=True).stdout
    return np.frombuffer(roh, np.uint8).reshape(-1, h, b, 3), float(z) / float(n)


def schreibe_video(datei, bilder, fps, ton=None):
    """As lossless .mkv, for everything a stage keeps computing with. Otherwise for viewing."""
    n, h, b, _ = bilder.shape
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{b}x{h}", "-r", str(fps), "-i", "-"]
    if ton:
        cmd += ["-i", str(ton), "-map", "0:v", "-map", "1:a?", "-c:a", "aac", "-af", "apad", "-shortest"]  # pad the sound, else it shortens the picture
    genau = str(datei).endswith(".mkv")
    cmd += [*(["-c:v", "ffv1", "-level", "3", "-g", "1", "-pix_fmt", "bgr0"] if genau else ["-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]), str(datei)]
    subprocess.run(cmd, input=np.ascontiguousarray(bilder).tobytes(), check=True)


def skaliere(bilder, hoehe, breite):
    """Lanczos per frame. bilder: (n, h, w, 3) or (n, h, w), uint8."""
    if bilder.shape[1:3] == (hoehe, breite):
        return bilder
    from PIL import Image

    return np.stack([np.asarray(Image.fromarray(x).resize((breite, hoehe), Image.Resampling.LANCZOS)) for x in bilder])


def weite(maske, pixel):
    """Grows a boolean mask (n, h, w) by this many pixels."""
    if pixel <= 0:
        return maske
    from PIL import Image, ImageFilter

    klein = max(1, pixel // 8)  # computing coarsely is enough, the edge gets soft anyway
    n, h, b = maske.shape
    aus = np.empty_like(maske)
    for i, m in enumerate(maske):
        x = Image.fromarray((m * 255).astype(np.uint8)).resize((max(1, b // klein), max(1, h // klein)), Image.Resampling.BOX).point(lambda v: 255 if v else 0)
        aus[i] = np.asarray(x.filter(ImageFilter.MaxFilter(2 * max(1, round(pixel / klein)) + 1)).resize((b, h), Image.Resampling.NEAREST)) > 0
    return aus


def weich(maske, pixel):
    """Soft edge inwards and outwards, shape (n, h, w), 0..1."""
    from PIL import Image, ImageFilter

    return np.stack([np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(pixel)), np.float32) / 255 for m in maske.astype(np.float32)])


def radiere(bilder, maske):
    """Fills the mask softly from its surroundings, from coarse to fine."""
    from PIL import Image

    n, h, b, _ = bilder.shape
    aus = np.empty_like(bilder)
    for i in range(n):
        m = maske[i]
        if not m.any():
            aus[i] = bilder[i]
            continue
        w = (~m).astype(np.float32)
        farbe, summe = np.zeros((h, b, 3), np.float32), np.zeros((h, b), np.float32)
        for teiler in (128, 64, 32, 16, 8):
            g = (max(1, b // teiler), max(1, h // teiler))
            kl = lambda a: np.asarray(Image.fromarray(a).resize(g, Image.Resampling.BOX))
            ww = kl(w)
            c = np.stack([kl(bilder[i, ..., j].astype(np.float32) * w) for j in range(3)], -1) / np.maximum(ww, 1e-4)[..., None]
            gr = lambda a: np.asarray(Image.fromarray(a).resize((b, h), Image.Resampling.BILINEAR))
            sicher = np.clip(gr((ww > 0.3).astype(np.float32)), 0, 1)
            neu = np.stack([gr(np.where(ww > 0.3, c[..., j], 0).astype(np.float32)) for j in range(3)], -1) / np.maximum(sicher, 1e-4)[..., None]
            farbe = np.where(summe[..., None] == 0, neu, farbe * (1 - sicher[..., None]) + neu * sicher[..., None])
            summe = np.maximum(summe, sicher)
        rest = bilder[i][~m].mean(0) if (~m).any() else 127
        farbe = np.where(summe[..., None] > 0, farbe, rest)
        aus[i] = np.where(m[..., None], np.clip(farbe, 0, 255), bilder[i])
    return aus


def einsetzen(alt, neu, deckung):
    """neu where deckung is 1. Where it is 0, alt stays identical to the bit."""
    d = deckung[..., None].astype(np.float32)
    aus = np.where(d > 0, np.rint(alt * (1 - d) + neu * d), alt)
    return np.clip(aus, 0, 255).astype(np.uint8)


def farbe_angleichen(neu, alt, bleibt):
    """Measure the colour offset between neu and alt where nothing should change, and subtract it everywhere."""
    if bleibt.sum() < 500:
        return neu
    versatz = np.clip(alt[bleibt].astype(np.float32).mean(0) - neu[bleibt].astype(np.float32).mean(0), -12, 12)
    return np.clip(neu + versatz, 0, 255).astype(np.uint8)


def latente_freigabe(maske, F, H, W, schwelle=0.02):
    """Pixel mask to latent cells: a cell is free as soon as enough of it is affected."""
    return (regionen.deckung(maske.astype(np.float32), F, H, W) > schwelle).astype(np.float32)


def daneben(korrektur, frei, sonst):
    """A per-frame correction that must not apply in the free frames: there the model paints a flash or smoke that the reference does not show. The one of the neighbouring frames carries on. If all frames are free, sonst decides."""
    if frei is None or not frei.any():
        return korrektur
    if frei.all():
        return sonst(korrektur)
    i, flach = np.arange(len(korrektur)), korrektur.reshape(len(korrektur), -1)
    return np.stack([np.interp(i, i[~frei], s[~frei]) for s in flach.T], 1).reshape(korrektur.shape).astype(np.float32)


def farbe_halten(bilder, vorlage, staerke=1.0, zelle=320, frei=None):
    """Brings back brightness and colour of the reference over large areas. Fine detail stays as the model made it. A finer grid gives coloured halos around figures. frei: see daneben()."""
    n, h, b, _ = bilder.shape
    H, B = max(2, round(h / zelle)), max(2, round(b / zelle))
    klein = lambda x: skaliere(x, H, B).astype(np.float32)
    weg = daneben((klein(vorlage[:n]) - klein(bilder)) * staerke, frei, lambda w: np.maximum(w, 0))
    rand = np.pad(weg, ((1, 1), (0, 0), (0, 0), (0, 0)), "edge")
    weg = (rand[:-2] + 2 * rand[1:-1] + rand[2:]) / 4

    def gewichte(aus, ein):
        lage = np.clip((np.arange(aus) + 0.5) * ein / aus - 0.5, 0, ein - 1)
        return np.maximum(0, 1 - np.abs(lage[:, None] - np.arange(ein)[None])).astype(np.float32)

    y, x = gewichte(h, H), gewichte(b, B)
    return np.stack([np.clip(np.rint(f + np.einsum("hH,HBc,bB->hbc", y, d, x, optimize=True)), 0, 255).astype(np.uint8) for f, d in zip(bilder, weg, strict=True)])


def licht_halten(bilder, vorlage, staerke=0.8, traege=6, frei=None):
    """Ties brightness and contrast per frame to the reference, smoothed over time: LTX otherwise renders dark scenes almost black.

    frei: (n,) bool, see daneben(). If a fire burns the whole time, it only brightens, never subtracts.
    """
    gewicht = np.array([0.299, 0.587, 0.114], np.float32)

    def mass(x):
        y = skaliere(x, 36, 64).astype(np.float32) @ gewicht
        return y.mean((1, 2)), y.std((1, 2))

    (mb, sb), (mv, sv) = mass(bilder), mass(vorlage[: len(bilder)])
    k = np.arange(-3 * traege, 3 * traege + 1)
    kern_ = np.exp(-(k**2) / (2 * traege**2))
    glatt = lambda w: np.convolve(np.pad(w, 3 * traege, "edge"), kern_ / kern_.sum(), "valid")
    faktor, weg = np.clip(sv / np.maximum(sb, 1), 0.75, 1.4) ** staerke, (mv - mb) * staerke
    faktor, weg = glatt(daneben(faktor, frei, np.ones_like)), glatt(daneben(weg, frei, lambda w: np.maximum(w, 0)))
    return np.stack([np.clip(np.rint((f - m) * g + m + w), 0, 255).astype(np.uint8) for f, m, g, w in zip(bilder.astype(np.float32), mb, faktor, weg, strict=True)])


def farbe_je_figur(bilder, vorlage, masken, nummern, farbe=0.7, licht=0.15, zelle=16, frei=None):
    """Ties skin, hair and clothing of a figure to the colours of the reference. Measured and applied only inside its mask, so without halos.

    frei: see daneben(). In those frames the whole figure gets what was needed on average in the others, else the reference would take the coloured light away from a person again."""
    from PIL import Image, ImageFilter

    aus, (n, h, b, _) = bilder.copy(), bilder.shape
    H, B = h // zelle, b // zelle
    block = lambda x: x[: H * zelle, : B * zelle].reshape(H, zelle, B, zelle, -1).mean((1, 3))
    grau = np.array([0.299, 0.587, 0.114], np.float32)

    def weich(x):  # 3x3 twice
        for _ in range(2):
            r = np.pad(x, ((1, 1), (1, 1), (0, 0)))
            x = sum(r[i : i + H, j : j + B] for i in range(3) for j in range(3)) / 9
        return x

    for nr in nummern:
        felder = []
        for i in range(n):
            m = masken[i] == nr
            if m.sum() < 400:
                felder.append(None)
                continue
            innen = np.asarray(Image.fromarray(m).convert("L").filter(ImageFilter.MinFilter(5)), np.float32)[..., None] / 255
            felder.append((weich(block((vorlage[i].astype(np.float32) - bilder[i]) * innen)), weich(block(innen))))
        if frei is not None and frei[:n].any():
            da = np.array([f is not None for f in felder])
            if not (gut := da & ~frei[:n]).any():
                continue
            mittel = np.zeros((n, 3), np.float32)
            mittel[gut] = [f[0].sum((0, 1)) / f[1].sum() for f, g in zip(felder, gut) if g]
            mittel = daneben(mittel, ~gut, None)
            felder = [f if f is None or gut[i] else (mittel[i] * f[1], f[1]) for i, f in enumerate(felder)]
        for i in range(n):
            if felder[i] is None:
                continue
            nah = [f for f in felder[max(0, i - 2) : i + 3] if f is not None]
            weg = sum(f[0] for f in nah) / np.maximum(sum(f[1] for f in nah), 1e-3)
            hell = (weg @ grau)[..., None]
            weg = farbe * (weg - hell) + licht * hell
            gross = np.stack([np.asarray(Image.fromarray(weg[..., c].astype(np.float32)).resize((b, h), Image.Resampling.BILINEAR)) for c in range(3)], -1)
            g = np.asarray(Image.fromarray(masken[i] == nr).convert("L").filter(ImageFilter.MinFilter(7)).filter(ImageFilter.GaussianBlur(3)), np.float32)[..., None] / 255
            aus[i] = np.clip(np.rint(aus[i] + gross * g), 0, 255).astype(np.uint8)
    return aus


# ---------- Model ----------

@dataclass
class Text:
    kopf: str
    stuecke: list = field(default_factory=list)  # (text, deckung(F, H, W) -> weight or None for everywhere)


def rauschwert(seed, plan):
    """Seed for the noise between the steps. It depends on the position in the plan: two partial plans of the same run would otherwise get the same twice."""
    return seed + 10000 * (1 + VOLL.index(plan[0]))


def rauschend(seed, model, audio_state, **wie):
    """Like denoise_loop, with new noise after every step, from the same package. There has to be an audio track there: without sound an empty one runs along that the net never sees."""
    import mlx.core as mx
    from ltx_core_mlx.components.diffusion_steps import EulerAncestralDiffusionStep
    from ltx_core_mlx.conditioning.types.latent_cond import LatentState
    from ltx_pipelines_mlx.utils.samplers import euler_ancestral_denoising_loop

    netz = model
    if audio_state is None:
        leer = mx.zeros((1, 1, 1))
        audio_state = LatentState(latent=leer, clean_latent=leer, denoise_mask=mx.ones((1, 1, 1)))

        def netz(**k):
            return model(**{n: None if n.startswith("audio_") else w for n, w in k.items()})[0], k["audio_latent"]

    return euler_ancestral_denoising_loop(audio_state=audio_state, stepper=EulerAncestralDiffusionStep(), transformer=netz, noise_seed=seed, **wie)


class Kern:
    fassung = "ltx"

    def __init__(self, fassung="ltx"):
        self.fassung, ordner = fassung, MODELL / LTX[fassung]["ordner"]
        speicher.belege(1, "video model LTX")  # lock and main switch, nothing is loading here yet. Each job checks the room according to its size
        if not ordner.is_dir() or not LTX[fassung]["text"] and not (ordner / "text_encoder.safetensors").is_file():  # else the package would look up the name on Hugging Face or, with a half download, silently take Gemma 3
            raise SystemExit(f"{ordner} is missing or incomplete. What to do: node src/cli.js bereit video-{'ltx23' if fassung == 'ltx' else fassung}")
        from ltx_pipelines_mlx.ic_lora import ICLoraPipeline

        lora = str(next((MODELL / "ltx-union-control").glob("*.safetensors")))
        self.pipe = ICLoraPipeline(str(ordner), lora_paths=[(lora, 1.0)], gemma_model_id=str(MODELL / (LTX[fassung]["text"] or LTX[fassung]["ordner"])), low_ram_streaming=speicher.nachlesen())
        self.texte = {}
        self.mit_ton, self.ton = False, None  # sound only for whole clips, it hardly affects the picture (compared on the model)

    def _belege(self, gb, wofuer, *weichen):
        speicher.belege(gb, wofuer, *weichen)

    def entlade(self):
        """Only the net. _modell() fetches it again."""
        self.pipe.dit, self.pipe._loaded = None, False

    def bedarf(self, n, h, b, kodiert=0):
        """GB added for n frames at b x h, without what this core already holds. kodiert: frames of the reference, converted to b x h.

        The image part decides. When decoding, the smallest way without spatial tiles counts, more room only makes it faster."""
        from ltx_core_mlx.model.video_vae.tiling import TemporalTilingConfig, TilingConfig
        from ltx_core_mlx.model.video_vae.video_vae import _compute_decode_tiling, estimate_decode_peak_bytes

        form, netz = (1, 128, (n - 1) // 8 + 1, h // 32, b // 32), 3 if speicher.nachlesen() else 24
        rest = 2 if h * b // 1024 > GROSS else netz  # is still alongside while decoding
        gb = lambda kacheln: estimate_decode_peak_bytes(form, kacheln) / 2**30
        aus = min(gb(None), gb(TilingConfig(temporal_config=TemporalTilingConfig(40, 8))))
        if aus > (budget := speicher.dekodieren(rest)):  # on this machine it only works in spatial tiles
            aus = gb(_compute_decode_tiling(form, budget_bytes=budget * 2**30))
        elif aus > speicher.MINDESTENS:  # dekodieren() computes it this way, else bilder() tiles spatially after all just above the need
            aus = math.ceil(aus) + speicher.RESERVE
        ein = min(kodiert * h * b, 21e6) * 700 / 2**30  # see latente()
        return max(ein + netz, aus + rest) - (0 if self.pipe.dit is None else netz)

    def platz(self, n, h, b, kodiert=0):
        """At the start of every job, because in the background process a large one can follow a small one."""
        if h * b // 1024 > GROSS:
            speicher.weiche()
        self._belege(self.bedarf(n, h, b, kodiert), "video model LTX")

    def _text(self, text):
        self.vorbereiten([text])
        return self.texte[text.kopf, *(t for t, _ in text.stuecke)]

    def vorbereiten(self, texte):
        """All texts at once, then the text part is unloaded: text and video model do not fit well into memory together."""
        fehlt = [s for s in dict.fromkeys((t.kopf, *(s for s, _ in t.stuecke)) for t in texte) if s not in self.texte]
        if fehlt:
            self._belege(LTX[self.fassung]["text_gb"] + 0.4 * min(6, len(fehlt)), "text model LTX", self.entlade)
            self.texte.update(zip(fehlt, speicher.texte_kodieren(self.pipe, [(k, list(s)) for k, *s in fehlt]), strict=True))

    def _modell(self):
        from ltx_core_mlx.model.transformer.model import X0Model

        self.pipe.load()
        self.pipe._fuse_loras()
        return X0Model(self.pipe.dit)

    def latente(self, bilder, H, W):
        import mlx.core as mx
        from ltx_core_mlx.model.video_vae.tiling import SpatialTilingConfig, TemporalTilingConfig, TilingConfig

        x = skaliere(bilder, H * 32, W * 32).astype(np.float32) / 127.5 - 1
        if x.ndim == 3:
            x = np.repeat(x[..., None], 3, -1)
        v, enc = mx.array(x.transpose(3, 0, 1, 2)[None]).astype(mx.bfloat16), self.pipe.vae_encoder
        gross = x[..., 0].size > 20e6  # undivided, encoding costs about 700 bytes per pixel
        kacheln = TilingConfig(SpatialTilingConfig(512, 64), TemporalTilingConfig(80, 24))
        aus = enc.tiled_encode(v, kacheln).astype(mx.bfloat16) if gross else enc.encode(v)
        mx.eval(aus)
        return aus

    def bilder(self, latent):
        import mlx.core as mx
        from ltx_core_mlx.model.video_vae.video_vae import _compute_decode_tiling

        # spatial tiles during decoding leave faint stripes. Better to unload the video model than to tile.
        if latent.shape[3] * latent.shape[4] > GROSS:
            self.entlade()
        mx.clear_cache()
        os.environ["LTX2_VAE_DECODE_BUDGET_GB"] = str(speicher.dekodieren(mx.get_active_memory() / 2**30, speicher.hergebbar()))
        dec, kacheln = self.pipe.video_decoder_block.load(), _compute_decode_tiling(latent.shape, frame_rate=24.0)
        if kacheln and kacheln.spatial_config:
            print("Little memory: the picture is made in tiles, faint stripes are possible", flush=True)
        teile = []
        for x in dec.tiled_decode(latent, kacheln):
            y = mx.clip((x[0].astype(mx.float32) + 1) * 127.5 + 0.5, 0, 255).astype(mx.uint8)
            mx.eval(y)
            teile.append(np.array(y).transpose(1, 2, 3, 0))
        return np.concatenate(teile)

    def ton_datei(self, ziel, sekunden):
        """Writes the sound of the last run. True if there was one."""
        if self.ton is None:
            return False
        from ltx_pipelines_mlx.utils._orchestration import save_waveform

        self.pipe.audio_decoder_block.load()
        save_waveform(self.pipe.audio_decoder_block(self.pipe.audio_patchifier.unpatchify(self.ton)), str(ziel), sample_rate=48000)
        return True

    def _hoch(self, latent):
        import mlx.core as mx

        if self.pipe.upsampler is None:
            self.pipe._load_upsampler()
        enc = self.pipe.vae_encoder
        x = enc.denormalize_latent(latent.transpose(0, 2, 3, 4, 1)).transpose(0, 4, 1, 2, 3)
        x = enc.normalize_latent(self.pipe.upsampler(x).transpose(0, 2, 3, 4, 1)).transpose(0, 4, 1, 2, 3)
        mx.eval(x)
        return x

    def kacheln_mischen(self, latent, felder, plan, *, text_je, tiefe_je, streng_je, fps, seed, tiefe_staerke=1.0):
        """Refines a large latent in overlapping tiles. They are blended after every step, so there are no seams.

        felder: list (f0, f1, h0, h1, w0, w1) in latent cells. text_je, tiefe_je, streng_je: per tile.
        """
        import mlx.core as mx

        self.vorbereiten(text_je)
        self._modell()
        mx.random.seed(seed)
        x = latent * (1 - plan[0]) + mx.random.normal(latent.shape) * plan[0]
        _, _, F, H, W = latent.shape

        def rampe(a, z, ganz, nachbarn):
            g = np.ones(z - a, np.float32)
            for i in range(z - a):
                for b0, b1 in nachbarn:
                    if (b0, b1) == (a, z):
                        continue
                    if a < b1 <= z and b0 < a and i < b1 - a:
                        g[i] = min(g[i], (i + 0.5) / (b1 - a))
                    if a <= b0 < z and b1 > z and i >= b0 - a:
                        g[i] = min(g[i], (z - a - i - 0.5) / (z - b0))
            return g

        achse = lambda i, j: {(f[i], f[j]) for f in felder}
        gewichte = []
        for f in felder:
            zt = rampe(f[0], f[1], F, achse(0, 1))
            if f[0] > 0:
                zt[0] = 1e-3  # the first cell of a tile stands for only one frame, in the middle of the clip it does not count
            gewichte.append(mx.array(zt[:, None, None] * rampe(f[2], f[3], H, achse(2, 3))[None, :, None] * rampe(f[4], f[5], W, achse(4, 5))[None, None])[None, None])
        merke, rauscht = [{} for _ in felder], LTX[self.fassung]["rauscht"]
        for s in range(len(plan) - 1):
            summe, gesamt = mx.zeros(latent.shape), mx.zeros((1, 1, F, H, W))
            for f, g, text, tiefe, streng, m in zip(felder, gewichte, text_je, tiefe_je, streng_je, merke, strict=True):
                r = (slice(None), slice(None), slice(f[0], f[1]), slice(f[2], f[3]), slice(f[4], f[5]))
                h, b = f[3] - f[2], f[5] - f[4]
                wo = np.ones((f[1] - f[0], h, b), np.float32)
                neu = self._stufe(x[r].astype(mx.bfloat16), wo, h, b, [plan[s], 0.0] if rauscht else plan[s : s + 2], tiefe, tiefe_staerke, self._text(text), [w for _, w in text.stuecke], fps, seed, streng, merke=m)
                summe[r] = summe[r] + neu.astype(mx.float32) * g
                gesamt[r] = gesamt[r] + g
                mx.eval(summe, gesamt)
            if rauscht:  # the tiles deliver the finished image, noise is added once for all: else the noise would average out in the overlaps
                from ltx_core_mlx.components.diffusion_steps import EulerAncestralDiffusionStep

                x = EulerAncestralDiffusionStep().step(x, summe / gesamt, plan, s, noise=mx.random.normal(x.shape, key=mx.random.key(rauschwert(seed, plan[s:]))))
            else:
                x = summe / gesamt
        return x.astype(mx.bfloat16)

    def _stufe(self, start, frei, H, W, plan, tiefe, tiefe_staerke, text, abzug, fps, seed, streng, merke=None, mit_ton=True):
        """merke: cache of one tile. Then start is already noised and only this step follows."""
        import mlx.core as mx
        from ltx_core_mlx.conditioning.types.attention_strength_wrapper import ConditioningItemAttentionStrengthWrapper
        from ltx_core_mlx.utils.positions import compute_video_positions
        from ltx_pipelines_mlx.iclora_utils import reference_conditioning_from_latent
        from ltx_pipelines_mlx.utils.helpers import create_noised_state
        from ltx_pipelines_mlx.utils.samplers import denoise_loop

        F, n = start.shape[2], start.shape[2] * H * W
        freigabe = mx.array(frei.reshape(1, n, 1)).astype(mx.bfloat16)

        class Bleibt:
            def apply(self, state, _):
                return replace(state, denoise_mask=freigabe)

        dazu = [Bleibt()]
        if tiefe is not None and tiefe_staerke > 0:
            ref = (merke or {}).get("ref")
            ref = self.latente(tiefe, H // 2, W // 2) if ref is None else ref
            if merke is not None:
                merke["ref"] = ref
            c = reference_conditioning_from_latent(ref, frame_rate=fps, downscale_factor=2, strength=1.0)
            gewicht = tiefe_staerke if streng is None else mx.array((regionen.lockern(streng, F, H // 2, W // 2) * tiefe_staerke).reshape(1, -1))
            dazu.append(c if streng is None and tiefe_staerke >= 1 else ConditioningItemAttentionStrengthWrapper(conditioning=c, attention_mask=gewicht))
        token = start.transpose(0, 2, 3, 4, 1).reshape(1, n, 128)
        zustand = create_noised_state(base_shape=token.shape, conditionings=dazu, spatial_dims=(F, H, W), positions=compute_video_positions(F, H, W, frame_rate=fps),
                                      seed=seed, sigma=plan[0] if merke is None else 0.0, initial_latent=token)
        _, bereiche, (video_text, ton_text) = text
        maske = None
        if abzug:
            spalten = [(von, bis, g(F, H, W) if g else None) for (von, bis), g in zip(bereiche, abzug, strict=True)]
            maske = mx.array(regionen.abzug(spalten, F, H, W, zustand.latent.shape[1], video_text.shape[1]))[None, None]
        ton = None
        if self.mit_ton and mit_ton:
            from ltx_core_mlx.utils.positions import compute_audio_positions, compute_audio_token_count

            t = compute_audio_token_count((F - 1) * 8 + 1, frame_rate=fps)
            alt = self.ton if self.ton is not None and self.ton.shape[1] == t and plan[0] < 1 else None
            ton = create_noised_state(base_shape=(1, t, 128), conditionings=[], spatial_dims=(F, H, W), positions=compute_audio_positions(t), seed=seed + 1, sigma=plan[0], initial_latent=alt)
        wie = dict(model=self._modell(), video_state=zustand, audio_state=ton, video_text_embeds=video_text, audio_text_embeds=ton_text if ton is not None else None, sigmas=plan, video_cross_attention_mask=maske, show_progress=False)
        aus = rauschend(rauschwert(seed, plan), **wie) if LTX[self.fassung]["rauscht"] else denoise_loop(**wie)
        if ton is not None:
            self.ton = aus.audio_latent
        neu = aus.video_latent[:, :n].reshape(1, F, H, W, 128).transpose(0, 4, 1, 2, 3)
        mx.eval(neu)
        return neu

    def _grundlage(self, start, frei, H, W, plan, treu, seed, **rest):
        """Like _stufe. Cells in treu start only at the second step of the plan: they see the surroundings already forming and stay closer to the reference."""
        import mlx.core as mx

        if treu is None or not treu.any() or len(plan) < 3:
            return self._stufe(start, frei, H, W, plan, seed=seed, **rest)
        x, t = self._stufe(start, frei, H, W, plan[:2], seed=seed, **rest), mx.array(treu * frei)[None, None]
        nah = start * (1 - plan[1]) + mx.random.normal(start.shape, key=mx.random.key(seed + 17)) * plan[1]
        return self._stufe((x * (1 - t) + nah * t).astype(mx.bfloat16), frei, H, W, plan[1:], seed=seed, merke={}, **rest)

    def rechne(self, *, text, tiefe, groesse, fps, seed, quelle=None, frei=None, ab="neu", zwei_stufen=None, tiefe_staerke=1.0, streng=None, treu=None):
        """Returns the frames of the crop, (n, h, w, 3).

        tiefe: (n, h, w) or None. quelle: existing frames or None. frei: pixel mask (n, h, w), what may become new.
        treu: pixel mask where the result should stay closer to quelle (figures, products), only with "vorlage".
        ab: "neu" (8 + 3 steps), "bewegt" (5 + 2), "schnell" (5 + 1), "vorlage" (3 + 1, quelle is the engine video), "entwurf" or a starting point for editing. groesse: (width, height), divisible by 64. zwei_stufen: half size first, only useful with "neu".
        """
        import mlx.core as mx

        b, h = groesse
        if b % 64 or h % 64:
            raise ValueError(f"size {b}x{h} must be divisible by 64")
        n = len(quelle if quelle is not None else tiefe)
        if (n - 1) % 8:
            raise ValueError(f"{n} frames, 8k+1 required")
        F, H, W = (n - 1) // 8 + 1, h // 32, b // 32
        zwei = ab in ZWEI and min(b, h) >= 384 and b % 128 == 0 and h % 128 == 0 if zwei_stufen is None else zwei_stufen
        erst, dann = ZWEI.get(ab, (ab, ab))
        # if only the first frame is given, it is enough on its own: the encoder never looks ahead, the rest arises from noise
        nur_erstes = quelle is not None and frei is not None and AB[erst][0] == 1 and n > 1 and bool(frei[1:].all())
        self.platz(n, h, b, 0 if quelle is None else 1 if nur_erstes else n)
        fertig = self._text(text)
        self.pipe.prompt_encoder.free()
        self._modell()
        abzug = [g for _, g in text.stuecke]
        wo = np.ones((F, H, W), np.float32) if frei is None else latente_freigabe(regionen.auf_groesse(frei, h, b), F, H, W)
        if not wo.any():
            raise ValueError("Nothing released, there is nothing to compute")
        rest = lambda hh, ww: mx.zeros((1, 128, F - 1, hh, ww), dtype=mx.bfloat16)
        anfang = lambda hh, ww: mx.concatenate([self.latente(quelle[:1], hh, ww), rest(hh, ww)], 2) if nur_erstes else self.latente(quelle, hh, ww)
        voll = anfang(H, W) if quelle is not None else mx.zeros((1, 128, F, H, W), dtype=mx.bfloat16)
        streng = None if streng is None else regionen.auf_groesse(streng, h, b)  # else it only fits if computed at the size of the scene
        gemeinsam = dict(tiefe=tiefe, tiefe_staerke=tiefe_staerke, text=fertig, abzug=abzug, fps=fps, streng=streng)
        if zwei:
            hh, hw = H // 2, W // 2
            klein = anfang(hh, hw) if quelle is not None else mx.zeros((1, 128, F, hh, hw), dtype=mx.bfloat16)
            wo_klein = wo.reshape(F, hh, 2, hw, 2).max(axis=(2, 4))
            fest = None if treu is None else latente_freigabe(regionen.auf_groesse(treu, h, b), F, H, W, 0.3).reshape(F, hh, 2, hw, 2).mean(axis=(2, 4)) > 0.3
            halb = self._grundlage(klein, wo_klein, hh, hw, AB[erst], fest, seed, **gemeinsam)
            x = self._hoch(halb)
            m = mx.array(wo)[None, None]
            voll = (x * m + voll * (1 - m)).astype(mx.bfloat16)
            mx.eval(voll)
        neu = self._stufe(voll, wo, H, W, AB[dann if zwei else erst], seed=seed + 2 * zwei, mit_ton=not zwei, **gemeinsam)  # the sound is done after stage 1
        return self.bilder(neu)
