"""Wan 2.2 TI2V 5B as refiner: video in, video out. Distilled INT8 version FastMetal-5B-QAD by Hao AI Lab (Apache-2.0).

Net and schedule after FastVideo (Apache-2.0), VAE after Wan-Video (Apache-2.0), small encoder after madebyollin/taehv (MIT).
All without a batch axis, images and latents as (time, height, width, channel).
"""

import hashlib
import html
import json
import math
import re
from pathlib import Path

import numpy as np

import speicher

MODELL = Path(__file__).resolve().parent.parent / "modelle"
ORDNER = MODELL / "fastmetal-5b"
KLEIN = MODELL / "taehv"
SCHUB = 5.0  # shift of the schedule with which the model was distilled
GELERNT = (1000, 757, 522)  # steps of the distillation, before the shift


def verschoben(s, schub=SCHUB):
    return schub * s / (1 + (schub - 1) * s)


# ---------- Text ----------

def texte_kodieren(texte, laenge=512):
    """UMT5-XXL block by block from disk. So the memory need stays at one block instead of 11 GB. Result per text (tokens, 4096)."""
    import mlx.core as mx
    from tokenizers import Tokenizer

    lager = ORDNER / "texte"
    lager.mkdir(exist_ok=True)
    saeubern = lambda t: re.sub(r"\s+", " ", html.unescape(html.unescape(t))).strip()
    ort = {t: lager / (hashlib.sha256(saeubern(t).encode()).hexdigest()[:20] + ".npy") for t in texte}
    fehlt = [t for t in dict.fromkeys(texte) if not ort[t].is_file()]
    if fehlt:
        speicher.belege(4, "text model Wan")
        tok = Tokenizer.from_file(str(ORDNER / "tokenizer/tokenizer.json"))
        tok.no_padding()
        tok.enable_truncation(laenge)
        ids = [tok.encode(saeubern(t)).ids for t in fehlt]
        teil = json.loads((ORDNER / "text_encoder/model.safetensors.index.json").read_text())["weight_map"]
        offen = lambda namen: {n: mx.load(str(ORDNER / "text_encoder" / teil[n]))[n] for n in namen}
        tabelle = offen(["shared.weight"])["shared.weight"]
        xs = [tabelle[mx.array(i)].astype(mx.float32) for i in ids]
        mx.eval(xs)
        del tabelle
        norm = lambda x, w: mx.fast.rms_norm(x, w.astype(mx.float32), 1e-6)

        def eimer(n):
            d = np.arange(n)[None] - np.arange(n)[:, None]
            a = np.abs(d)
            fern = np.minimum(8 + (np.log(np.maximum(a, 1) / 8) / math.log(128 / 8) * 8).astype(int), 15)
            return mx.array(np.where(a < 8, a, fern) + 16 * (d > 0))

        for i in range(24):
            p = f"encoder.block.{i}."
            w = {k[len(p):]: v for k, v in offen([k for k in teil if k.startswith(p)]).items()}
            a = lambda n: w[f"layer.0.SelfAttention.{n}.weight"]
            for j, x in enumerate(xs):
                h, n = norm(x, w["layer.0.layer_norm.weight"]).astype(mx.bfloat16), len(x)
                q, k, v = ((h @ a(b).T).reshape(n, 64, 64).transpose(1, 0, 2) for b in "qkv")
                lage = a("relative_attention_bias")[eimer(n)].transpose(2, 0, 1).astype(mx.float32)
                g = mx.softmax(q.astype(mx.float32) @ k.astype(mx.float32).transpose(0, 2, 1) + lage, axis=-1).astype(mx.bfloat16)
                x = x + ((g @ v).transpose(1, 0, 2).reshape(n, 4096) @ a("o").T).astype(mx.float32)
                h = norm(x, w["layer.1.layer_norm.weight"]).astype(mx.bfloat16)
                d = lambda n: w[f"layer.1.DenseReluDense.{n}.weight"]
                z = h @ d("wi_0").T
                x = x + (((0.5 * z * (1 + mx.tanh(math.sqrt(2 / math.pi) * (z + 0.044715 * z**3)))) * (h @ d("wi_1").T)) @ d("wo").T).astype(mx.float32)
                mx.eval(x)
                xs[j] = x
            del w
            mx.clear_cache()
        ende = offen(["encoder.final_layer_norm.weight"])["encoder.final_layer_norm.weight"]
        for t, x in zip(fehlt, xs, strict=True):
            np.save(ort[t], np.array(norm(x, ende).astype(mx.float16)))
    return [np.load(ort[t]) for t in texte]


# ---------- Net ----------

class Netz:
    def __init__(self, ordner=ORDNER):
        import mlx.core as mx

        speicher.belege(7, "video model Wan")
        self.w = mx.load(str(ordner / "mlx_dit.safetensors"))
        self.bloecke = [{k[len(p):]: v for k, v in self.w.items() if k.startswith(p)} for p in (f"blocks.{i}." for i in range(30))]
        mx.eval(self.w)

    @staticmethod
    def lin(w, name, x):
        import mlx.core as mx

        return mx.quantized_matmul(x, w[name + ".weight"], w[name + ".weight.scales"], w[name + ".weight.biases"], transpose=True, group_size=64, bits=8) + w[name + ".bias"]

    @staticmethod
    def drehung(F, H, W, zeit=1.0):
        """Position per token as rotation angle. zeit: stretch of the time axis when the video has fewer frames per second than the 24 learned."""
        import mlx.core as mx

        def achse(n, d, schritt=1.0):
            return np.outer(np.arange(n) * schritt, 1 / 10000 ** (np.arange(0, d, 2) / d))

        t, h, b = achse(F, 44, zeit), achse(H, 42), achse(W, 42)
        w = np.concatenate([np.broadcast_to(a, (F, H, W, a.shape[-1])) for a in (t[:, None, None], h[None, :, None], b[None, None])], -1).reshape(F * H * W, 1, 64)
        return mx.array(np.cos(w).astype(np.float32)), mx.array(np.sin(w).astype(np.float32))

    def text(self, t):
        import mlx.core as mx
        import mlx.nn as nn

        x = mx.zeros((512, 4096), dtype=mx.float16)
        x[: len(t)] = mx.array(t).astype(mx.float16)  # the model was trained with padded zeros
        return self.lin(self.w, "condition_embedder.text_embedder.linear_2", nn.gelu_approx(self.lin(self.w, "condition_embedder.text_embedder.linear_1", x)))

    def __call__(self, x, sigma, text, dreh, abzug=None):
        """x: (F, H, W, 48) noised. sigma: a number or per token (n,). Returns the direction (noise minus image). abzug: additive mask (n, 512) from image to text."""
        import mlx.core as mx
        import mlx.nn as nn

        F, H, W, C = x.shape
        z = x.astype(mx.float16).reshape(F, H // 2, 2, W // 2, 2, C).transpose(0, 1, 3, 5, 2, 4).reshape(-1, C * 4)
        z = self.lin(self.w, "patch_embedding", z)
        n = len(z)
        f = mx.array(sigma, dtype=mx.float32).reshape(-1, 1) * 1000 * mx.exp(-math.log(10000) * mx.arange(128) / 128)
        f = mx.concatenate([mx.cos(f), mx.sin(f)], -1).astype(mx.float16)
        e = self.lin(self.w, "condition_embedder.time_embedder.linear_2", nn.silu(self.lin(self.w, "condition_embedder.time_embedder.linear_1", f)))
        e6 = self.lin(self.w, "condition_embedder.time_proj", nn.silu(e)).reshape(len(f), 6, -1).transpose(1, 0, 2).astype(mx.float32)
        norm = lambda a, w=None, b=None: mx.fast.layer_norm(a.astype(mx.float32), w, b, 1e-6)
        cos, sin = dreh

        def drehe(a):
            a = a.astype(mx.float32).reshape(n, 24, 64, 2)
            r, i = a[..., 0], a[..., 1]
            return mx.stack([r * cos - i * sin, r * sin + i * cos], -1).reshape(n, 24, 128).astype(mx.float16)

        koepfe = lambda a: a.reshape(-1, 24, 128)
        acht = lambda q, k, v, m=None: mx.fast.scaled_dot_product_attention(*(a.transpose(1, 0, 2)[None] for a in (q, k, v)), scale=128**-0.5, mask=m)[0].transpose(1, 0, 2).reshape(n, -1)
        rms = lambda a, w: mx.fast.rms_norm(a, w, 1e-6)
        z = z.astype(mx.float32)
        for w in self.bloecke:
            v1, s1, g1, v2, s2, g2 = w["scale_shift_table"][0].astype(mx.float32)[:, None] + e6
            a = (norm(z) * (1 + s1) + v1).astype(mx.float16)
            q, k = drehe(koepfe(rms(self.lin(w, "to_q", a), w["norm_q.weight"]))), drehe(koepfe(rms(self.lin(w, "to_k", a), w["norm_k.weight"])))
            z = z + self.lin(w, "to_out", acht(q, k, koepfe(self.lin(w, "to_v", a)))) * g1
            a = norm(z, w["self_attn_residual_norm.norm.weight"].astype(mx.float32), w["self_attn_residual_norm.norm.bias"].astype(mx.float32)).astype(mx.float16)
            q, k = koepfe(rms(self.lin(w, "attn2.to_q", a), w["attn2.norm_q.weight"])), koepfe(rms(self.lin(w, "attn2.to_k", text), w["attn2.norm_k.weight"]))
            z = z + self.lin(w, "attn2.to_out", acht(q, k, koepfe(self.lin(w, "attn2.to_v", text)), abzug))
            a = (norm(z) * (1 + s2) + v2).astype(mx.float16)
            z = z + self.lin(w, "ffn.fc_out", nn.gelu_approx(self.lin(w, "ffn.fc_in", a))) * g2
            mx.async_eval(z)
        v, s = self.w["scale_shift_table"][0].astype(mx.float32)[:, None] + e.astype(mx.float32)
        z = self.lin(self.w, "proj_out", (norm(z) * (1 + s) + v).astype(mx.float16))
        return z.reshape(F, H // 2, W // 2, 2, 2, C).transpose(0, 1, 3, 2, 4, 5).reshape(F, H, W, C).astype(mx.float32)


# ---------- VAE ----------

class Vae:
    """Full VAE of Wan 2.2: 16 x 16 pixels and 4 frames per cell, 48 channels. Computes piecewise in time, the result is the same."""

    def __init__(self, ordner=ORDNER):
        import mlx.core as mx

        speicher.belege(4, "image part Wan")
        self.w = {}
        for k, v in mx.load(str(ordner / "vae/diffusion_pytorch_model.safetensors")).items():
            if v.ndim == 5:  # convolution over 3 frames as a flat convolution over three times as many channels
                o, i, d, h, b = v.shape
                v = v.transpose(0, 3, 4, 2, 1).reshape(o, h, b, d * i)
            elif v.ndim == 4 and not k.endswith("gamma"):
                v = v.transpose(0, 2, 3, 1)
            elif k.endswith("gamma"):
                v = v.reshape(-1)
            self.w[k] = v.astype(mx.float16)
        k = json.loads((ordner / "vae/config.json").read_text())
        self.mitte, self.streuung = (mx.array(np.array(k[n], np.float32)) for n in ("latents_mean", "latents_std"))
        self.merk = {}

    def falte(self, name, x, schritt=1, rand=None):
        import mlx.core as mx

        w = self.w[name + ".weight"]
        if w.shape[-1] == 3 * x.shape[-1]:
            alt = self.merk.get(name)
            z = mx.concatenate([mx.zeros((2, *x.shape[1:]), x.dtype) if alt is None else alt, x])
            self.merk[name] = z[-2:]
            x = mx.concatenate([z[:-2], z[1:-1], z[2:]], -1)
        return mx.conv2d(x, w, stride=schritt, padding=w.shape[1] // 2 if rand is None else rand) + self.w[name + ".bias"]

    def norm(self, name, x):
        import mlx.core as mx

        return mx.fast.rms_norm(x, self.w[name + ".gamma"], 1e-12)

    def rest(self, p, x):
        import mlx.nn as nn

        kurz = self.falte(p + ".conv_shortcut", x) if p + ".conv_shortcut.weight" in self.w else x
        x = self.falte(p + ".conv1", nn.silu(self.norm(p + ".norm1", x)))
        return self.falte(p + ".conv2", nn.silu(self.norm(p + ".norm2", x))) + kurz

    def mittelteil(self, p, x):
        import mlx.core as mx

        x = self.rest(p + ".resnets.0", x)
        t, h, b, c = x.shape
        q, k, v = mx.split(self.falte(p + ".attentions.0.to_qkv", self.norm(p + ".attentions.0.norm", x)).reshape(t, 1, h * b, 3 * c), 3, -1)
        x = x + self.falte(p + ".attentions.0.proj", mx.fast.scaled_dot_product_attention(q, k, v, scale=c**-0.5).reshape(t, h, b, c))
        return self.rest(p + ".resnets.1", x)

    def _runter(self, i, x, erstes):
        import mlx.core as mx

        p, zeit = f"encoder.down_blocks.{i}", i in (1, 2)
        alt = x
        for j in range(2):
            x = self.rest(f"{p}.resnets.{j}", x)
        raum = 2 if i < 3 else 1
        if raum == 2:
            x = self.falte(p + ".downsampler.resample.1", mx.pad(x, [(0, 0), (0, 1), (0, 1), (0, 0)]), 2, 0)
            if zeit:
                name = p + ".downsampler.time_conv"
                z, self.merk[name] = x if erstes else mx.concatenate([self.merk[name], x]), x[-1:]
                if not erstes:
                    z = mx.concatenate([z[:-2:2], z[1:-1:2], z[2::2]], -1)
                    x = mx.conv2d(z, self.w[name + ".weight"]) + self.w[name + ".bias"]
        takt = 2 if zeit else 1
        if takt == 2 and len(alt) % 2:
            alt = mx.concatenate([mx.zeros_like(alt[:1]), alt])
        t, h, b, c = alt.shape
        k = alt.reshape(t // takt, takt, h // raum, raum, b // raum, raum, c).transpose(0, 2, 4, 6, 1, 3, 5)  # channel first, then time, height, width
        aus = x.shape[-1]
        return x + k.reshape(*k.shape[:3], aus, -1).mean(-1)

    def _hoch(self, i, x, erstes):
        import mlx.core as mx

        p, zeit = f"decoder.up_blocks.{i}", i in (0, 1)
        alt = x
        for j in range(3):
            x = self.rest(f"{p}.resnets.{j}", x)
        if i == 3:
            return x
        if zeit and not erstes:
            x = self.falte(p + ".upsampler.time_conv", x)
            t, h, b, c = x.shape
            x = x.reshape(t, h, b, 2, c // 2).transpose(0, 3, 1, 2, 4).reshape(2 * t, h, b, c // 2)
        x = self.falte(p + ".upsampler.resample.1", mx.repeat(mx.repeat(x, 2, 1), 2, 2))
        t, h, b, c = alt.shape
        takt, aus = 2 if zeit else 1, x.shape[-1]
        k = mx.repeat(alt, aus * takt * 4 // c, -1).reshape(t, h, b, aus, takt, 2, 2).transpose(0, 4, 1, 5, 2, 6, 3).reshape(t * takt, 2 * h, 2 * b, aus)
        return x + (k[takt - 1 :] if erstes else k)

    def kodiere(self, bilder, je=8):
        """(4k+1, h, w, 3) uint8 to latents (k+1, h/16, w/16, 48), normalised."""
        import mlx.core as mx
        import mlx.nn as nn

        self.merk, aus = {}, []
        for a, z in [(0, 1), *((i, min(i + je, len(bilder))) for i in range(1, len(bilder), je))]:
            x = mx.array(bilder[a:z]).astype(mx.float16) / 127.5 - 1
            t, h, b, _ = x.shape
            x = x.reshape(t, h // 2, 2, b // 2, 2, 3).transpose(0, 1, 3, 5, 4, 2).reshape(t, h // 2, b // 2, 12)
            x = self.falte("encoder.conv_in", x)
            for i in range(4):
                x = self._runter(i, x, a == 0)
            x = self.falte("encoder.conv_out", nn.silu(self.norm("encoder.norm_out", self.mittelteil("encoder.mid_block", x))))
            x = self.falte("quant_conv", x)[..., :48].astype(mx.float32)
            aus.append((x - self.mitte) / self.streuung)
            mx.eval(aus[-1], self.merk)
        self.merk = {}
        mx.clear_cache()
        return mx.concatenate(aus)

    def dekodiere(self, felder, je=1):
        """Latents to (4k+1, h, w, 3) uint8."""
        import mlx.core as mx
        import mlx.nn as nn

        self.merk, aus = {}, []
        felder = (felder.astype(mx.float32) * self.streuung + self.mitte).astype(mx.float16)
        for a, z in [(0, 1), *((i, min(i + je, len(felder))) for i in range(1, len(felder), je))]:
            x = self.mittelteil("decoder.mid_block", self.falte("decoder.conv_in", self.falte("post_quant_conv", felder[a:z])))
            for i in range(4):
                x = self._hoch(i, x, a == 0)
            x = self.falte("decoder.conv_out", nn.silu(self.norm("decoder.norm_out", x)))
            t, h, b, _ = x.shape
            x = x.reshape(t, h, b, 3, 2, 2).transpose(0, 1, 5, 2, 4, 3).reshape(t, 2 * h, 2 * b, 3)
            x = mx.clip((x.astype(mx.float32) + 1) * 127.5 + 0.5, 0, 255).astype(mx.uint8)
            mx.eval(x, self.merk)
            aus.append(np.array(x))
        self.merk = {}
        mx.clear_cache()
        return np.concatenate(aus)


class KleinerVae:
    """Rebuild of the VAE at a fraction of the computation (taehv). stark: the larger decoder."""

    def __init__(self, stark=True, ordner=KLEIN):
        import mlx.core as mx

        speicher.belege(2, "image part Wan")
        self.stark, self.merk = stark, {}
        self.w = {}
        for n in ("taew2_2", "taew2_2_super") if stark else ("taew2_2",):
            for k, v in mx.load(str(ordner / f"{n}.safetensors")).items():
                if k.startswith("encoder" if n == "taew2_2" and stark else ""):
                    self.w[k] = (v.transpose(0, 2, 3, 1) if v.ndim == 4 else v).astype(mx.float16)

    def falte(self, name, x, schritt=1, teile=1):
        import mlx.core as mx

        w = self.w[name + ".weight"]
        x = mx.conv2d(x, w, stride=schritt, padding=w.shape[1] // 2, groups=teile)
        return x + self.w[name + ".bias"] if name + ".bias" in self.w else x

    def block(self, name, x):
        import mlx.core as mx
        import mlx.nn as nn

        alt = self.merk.get(name)
        z = mx.concatenate([x, mx.concatenate([mx.zeros_like(x[:1]) if alt is None else alt, x[:-1]])], -1)
        self.merk[name] = x[-1:]
        if name + ".conv.3.weight" in self.w:
            z = self.falte(name + ".conv.0", z, teile=z.shape[-1])
            return self.falte(name + ".conv.3", nn.relu(self.falte(name + ".conv.1", z))) + x
        z = self.falte(name + ".conv.4", nn.relu(self.falte(name + ".conv.2", nn.relu(self.falte(name + ".conv.0", z)))))
        return nn.relu(z + (self.falte(name + ".skip", x) if name + ".skip.weight" in self.w else x))

    def wachse(self, name, x, takt):
        w = self.w[name + ".conv.weight"]
        self.w[name + ".conv.weight"] = w[-x.shape[-1] * takt :]
        x = self.falte(name + ".conv", x)
        t, h, b, c = x.shape
        return x.reshape(t, h, b, takt, c // takt).transpose(0, 3, 1, 2, 4).reshape(t * takt, h, b, c // takt)

    @staticmethod
    def mische(x):
        """Channels to double edge length."""
        t, h, b, c = x.shape
        return x.reshape(t, h, b, c // 4, 2, 2).transpose(0, 1, 4, 2, 5, 3).reshape(t, 2 * h, 2 * b, c // 4)

    def kodiere(self, bilder, je=16):
        import mlx.core as mx
        import mlx.nn as nn

        self.merk, aus = {}, []
        bilder = np.concatenate([bilder, np.repeat(bilder[-1:], -len(bilder) % 4, 0)])
        for i in range(0, len(bilder), je):
            x = mx.array(bilder[i : i + je]).astype(mx.float16) / 255
            t, h, b, _ = x.shape
            x = nn.relu(self.falte("encoder.0", x.reshape(t, h // 2, 2, b // 2, 2, 3).transpose(0, 1, 3, 5, 2, 4).reshape(t, h // 2, b // 2, 12)))
            for n, takt in ((2, 2), (7, 2), (12, 1)):
                t, h, b, c = x.shape
                x = self.falte(f"encoder.{n}.conv", x.reshape(t // takt, takt, h, b, c).transpose(0, 2, 3, 1, 4).reshape(t // takt, h, b, c * takt))
                x = self.falte(f"encoder.{n + 1}", x, 2)
                for j in range(2, 5):
                    x = self.block(f"encoder.{n + j}", x)
            aus.append(self.falte("encoder.17", x).astype(mx.float32))
            mx.eval(aus[-1], self.merk)
        self.merk = {}
        mx.clear_cache()
        return mx.concatenate(aus)

    def dekodiere(self, felder, je=2):
        import mlx.core as mx
        import mlx.nn as nn

        self.merk, aus = {}, []
        for i in range(0, len(felder), je):
            x = felder[i : i + je].astype(mx.float16)
            if self.stark:
                x = self.falte("decoder.0", x)
                for n, takt in ((1, 1), (8, 2), (15, 2)):
                    for j in range(3):
                        x = self.block(f"decoder.{n + j}", x)
                    x = self.wachse(f"decoder.{n + 6}", self.mische(nn.relu(self.falte(f"decoder.{n + 3}", x))), takt)
            else:
                x = nn.relu(self.falte("decoder.1", mx.tanh(x / 3) * 3))
                for n, takt in ((3, 1), (9, 2), (15, 2)):
                    for j in range(3):
                        x = self.block(f"decoder.{n + j}", x)
                    x = self.falte(f"decoder.{n + 5}", self.wachse(f"decoder.{n + 4}", mx.repeat(mx.repeat(x, 2, 1), 2, 2), takt))
                x = nn.relu(x)
            x = mx.clip(self.mische(self.falte("decoder.22", x)).astype(mx.float32) * 255 + 0.5, 0, 255).astype(mx.uint8)
            mx.eval(x, self.merk)
            aus.append(np.array(x))
        self.merk = {}
        mx.clear_cache()
        return np.concatenate(aus)[3:]


# ---------- Refine ----------

def stuecke(n, fenster, ueber):
    """Splits n = 4k+1 frames into as few equally long pieces as possible of at most fenster frames, each 4k+1, with at least ueber in common."""
    k = 1
    while (l := -(-(n + (k - 1) * ueber) // k)) + (1 - l) % 4 > fenster:
        k += 1
    l += (1 - l) % 4
    return [(a, a + l) for a in (round(i * (n - l) / max(1, k - 1)) for i in range(k))]


class Wan:
    """Loads each part only when needed. vae: "klein" (seconds) or "voll" (finer, much slower)."""

    def __init__(self, vae="klein"):
        self.art, self._netz, self._vae, self._text = vae, None, None, {}

    @property
    def netz(self):
        self._netz = self._netz or Netz()
        return self._netz

    @property
    def vae(self):
        if not self._vae and not (ORDNER / "mlx_dit.safetensors").is_file():  # the image part loads first
            raise SystemExit("video model Wan is missing: werkzeuge/modelle-laden.sh video-wan")
        self._vae = self._vae or (Vae() if self.art == "voll" else KleinerVae(self.art != "winzig"))
        return self._vae

    def text(self, text):
        """text: string or kern.Text (head and pieces that apply only in their place). Returns (tokens, ranges)."""
        kopf, stuecke = (text, []) if isinstance(text, str) else (text.kopf, [t for t, _ in text.stuecke])
        if (kopf, *stuecke) not in self._text:
            werte, bereiche, passt, weg = texte_kodieren([kopf, *stuecke]), [], [], []  # one by one, otherwise the cyclist already colours the runner in the text model
            for t, w in zip([kopf, *stuecke], werte):
                n = sum(map(len, passt))
                da = n + len(w) <= 512  # what does not fit entirely is left out. The most important is at the front (regionen.nach_gewicht)
                bereiche.append((n, n + len(w) * da))
                (passt if da else weg).append(w if da else t)
            if weg:
                print(f"Surface: text too long, left without their own description: {' | '.join(weg)}", flush=True)
            self._text[(kopf, *stuecke)] = self.netz.text(np.concatenate(passt)), bereiche[1:]
        return self._text[(kopf, *stuecke)]

    def rechne(self, text, plan, *, felder=None, form=None, seed=1, zeit=1.0, treu=False, anteil=None):
        """plan: noise strengths falling to 0. felder: input video, without it starts from pure noise (then form = (F, H, W)).

        treu: straight path instead of new noise per step, stays closer to the reference.
        anteil: (F, H/2, W/2) in 0..1, how much of the noise applies there. So a figure stays closer to the reference than its surroundings.
        """
        import mlx.core as mx

        import regionen

        F, H, W = form or felder.shape[:3]
        mx.random.seed(seed)
        (t, bereiche), dreh = self.text(text), self.netz.drehung(F, H // 2, W // 2, zeit)
        abzug = None
        if bereiche:
            spalten = [(a, z, g(F, H // 2, W // 2)) for (a, z), (_, g) in zip(bereiche, text.stuecke) if z > a]
            abzug = mx.array(regionen.abzug(spalten, F, H // 2, W // 2, F * H * W // 4, 512)).astype(mx.float16)
        teil = 1.0 if anteil is None else mx.array(np.repeat(np.repeat(anteil, 2, 1), 2, 2)[..., None].astype(np.float32))
        stufe = lambda s: s if anteil is None else s * mx.array(anteil.reshape(-1).astype(np.float32))
        x = mx.random.normal((F, H, W, 48))
        if felder is not None:
            x = (1 - plan[0] * teil) * felder + plan[0] * teil * x
        for s, naechst in zip(plan, plan[1:]):
            v = self.netz(x, stufe(s), t, dreh, abzug)
            if treu:
                x = x + (naechst - s) * teil * v
            else:
                x = x - s * teil * v
                if naechst:
                    x = (1 - naechst * teil) * x + naechst * teil * mx.random.normal(x.shape)
            mx.eval(x)
        return x

    def veredle(self, bilder, text, plan=(0.45, 0.0), *, groesse=None, seed=1, fps=24, treu=False, anteil=None):
        """bilder: (4k+1, h, w, 3) uint8. groesse: (width, height), divisible by 32. anteil: pixel mask (n, h, w) in 0..1, see rechne."""
        import kern
        import regionen

        b, h = groesse or bilder.shape[2:0:-1]
        if b % 32 or h % 32 or len(bilder) % 4 != 1:
            raise ValueError(f"{len(bilder)} frames at {b}x{h}: 4k+1 frames and edges divisible by 32 required")
        x = self.vae.kodiere(kern.skaliere(bilder, h, b))
        if anteil is not None:
            anteil = 1 - regionen.deckung(1 - anteil, *x.shape[:1], h // 32, b // 32)
        return self.vae.dekodiere(self.rechne(text, list(plan), felder=x, seed=seed, zeit=24 / fps, treu=treu, anteil=anteil))[: len(bilder)]

    def lang(self, bilder, text, plan, *, groesse, seed=1, fps=24, treu=False, anteil=None, fenster=57, ueber=5):
        """Any length: as few equally long pieces as possible, softly blended into each other. text(frame numbers) gives the text of a piece.
        Frames missing up to 4k+1 are filled in and dropped again."""
        n = len(bilder)
        nr = np.minimum(np.arange(n + (1 - n) % 4), n - 1)
        aus = None
        for a, z in stuecke(len(nr), fenster, ueber):
            neu = self.veredle(bilder[nr[a:z]], text(nr[a:z]), plan, groesse=groesse, seed=seed, fps=fps, treu=treu, anteil=None if anteil is None else anteil[nr[a:z]])
            if aus is None:
                aus = neu
                continue
            m = len(aus) - a
            g = ((np.arange(m) + 1) / (m + 1))[:, None, None, None].astype(np.float32)
            aus = np.concatenate([aus[:a], np.rint(aus[a:] * (1 - g) + neu[:m] * g).astype(np.uint8), neu[m:]])
        return aus[:n]
