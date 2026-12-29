"""Checks on a tiny LTX model with random weights that our mask runs through the real chain and separates."""

import unittest

import numpy as np

try:
    import mlx.core as mx
    from ltx_core_mlx.conditioning.types.reference_video_cond import VideoConditionByReferenceLatent
    from ltx_core_mlx.model.transformer.model import LTXModel, LTXModelConfig, X0Model
    from ltx_core_mlx.utils.positions import compute_video_positions
    from ltx_pipelines_mlx.utils.helpers import create_noised_state
    from ltx_pipelines_mlx.utils.samplers import denoise_loop
except ImportError:
    mx = None

import kern
import regionen as r

F, H, W, TEXT = 3, 2, 3, 12


@unittest.skipIf(mx is None, "only in .venv-video")
class Verdrahtung(unittest.TestCase):
    def lauf(self, text, maske):
        mx.random.seed(3)
        modell = LTXModel(LTXModelConfig(num_layers=1, video_dim=64, audio_dim=32, video_num_heads=2, audio_num_heads=2, video_head_dim=32,
                                         audio_head_dim=16, av_cross_num_heads=2, av_cross_head_dim=16, timestep_embedding_dim=32))
        ref = VideoConditionByReferenceLatent(mx.ones((1, F, 128)) * 0.1, compute_video_positions(F, 1, 1, frame_rate=24.0), downscale_factor=2)
        zustand = create_noised_state(base_shape=(1, F * H * W, 128), conditionings=[ref], spatial_dims=(F, H, W),
                                      positions=compute_video_positions(F, H, W, frame_rate=24.0), seed=1, dtype=mx.float32)
        self.assertEqual(zustand.latent.shape[1], F * H * W + F)
        k = {} if maske is None else {"video_cross_attention_mask": mx.array(maske)[None, None]}
        aus = denoise_loop(model=X0Model(modell), video_state=zustand, audio_state=None, video_text_embeds=mx.array(text), audio_text_embeds=None,
                           sigmas=[1.0, 0.0], show_progress=False, **k)
        return np.array(aus.video_latent.astype(mx.float32))[0, : F * H * W]

    def test_text_wirkt_nur_in_seiner_region(self):
        m = np.zeros((17, 64, 96), np.uint8)
        m[:, :32, :32] = 1
        d = r.deckung(m == 1, F, H, W)
        maske = r.abzug([(4, 8, d)], F, H, W, F * H * W + F, TEXT, staerke=1e4)
        text = np.random.default_rng(0).normal(size=(1, TEXT, 64)).astype(np.float32)
        anders = text.copy()
        anders[0, 4:8] = np.random.default_rng(1).normal(size=(4, 64))
        innen = d.reshape(-1) > 0
        mit = np.abs(self.lauf(text, maske) - self.lauf(anders, maske)).max(1)
        ohne = np.abs(self.lauf(text, None) - self.lauf(anders, None)).max(1)
        self.assertGreater(mit[innen].min(), 1e-4)
        self.assertLess(mit[~innen].max(), 1e-6)
        self.assertGreater(ohne[~innen].min(), 1e-4)  # counter-check: without a mask it goes everywhere


@unittest.skipIf(mx is None, "only in .venv-video")
class NeuesRauschen(unittest.TestCase):
    """LTX-2.5 gets new noise after every step, with the loop from the package and without sound too."""

    PLAN = kern.VOLL[5:]

    def setUp(self):
        mx.random.seed(3)
        self.modell = X0Model(LTXModel(LTXModelConfig(num_layers=1, video_dim=64, audio_dim=32, video_num_heads=2, audio_num_heads=2, video_head_dim=32,
                                                      audio_head_dim=16, av_cross_num_heads=2, av_cross_head_dim=16, timestep_embedding_dim=32)))
        rng = np.random.default_rng(0)
        self.text, self.ton_text = (mx.array(rng.normal(size=(1, TEXT, b)).astype(np.float32)) for b in (64, 32))
        fest = VideoConditionByReferenceLatent(mx.ones((1, F, 128)) * 0.1, compute_video_positions(F, 1, 1, frame_rate=24.0), downscale_factor=2)
        self.bild = create_noised_state(base_shape=(1, F * H * W, 128), conditionings=[fest], spatial_dims=(F, H, W), positions=compute_video_positions(F, H, W, frame_rate=24.0), seed=1, sigma=self.PLAN[0], dtype=mx.float32)

    def wie(self, ton=None):
        return dict(model=self.modell, video_state=self.bild, audio_state=ton, video_text_embeds=self.text, audio_text_embeds=None if ton is None else self.ton_text, video_cross_attention_mask=None, show_progress=False)

    def test_ohne_ton_wie_von_hand(self):
        from dataclasses import replace

        from ltx_core_mlx.components.diffusion_steps import EulerAncestralDiffusionStep

        x, rausch = self.bild.latent, []
        mx.random.seed(7)
        for _ in self.PLAN[:-2]:
            rausch.append(mx.random.normal(x.shape))
            mx.random.normal((1, 1, 1))  # the empty audio track moves along
        for s in range(len(self.PLAN) - 1):
            fertig = denoise_loop(**self.wie() | {"video_state": replace(self.bild, latent=x)}, sigmas=[self.PLAN[s], 0.0]).video_latent
            x = EulerAncestralDiffusionStep().step(x, fertig, self.PLAN, s, noise=rausch[s] if s < len(rausch) else None)
            x = self.bild.clean_latent * (1 - self.bild.denoise_mask) + x * self.bild.denoise_mask
        aus = kern.rauschend(7, **self.wie(), sigmas=self.PLAN)
        np.testing.assert_allclose(np.array(aus.video_latent), np.array(x), atol=2e-3)
        np.testing.assert_allclose(np.array(aus.video_latent)[:, F * H * W :], 0.1, atol=1e-6)  # the depth stays as it is
        anders = kern.rauschend(8, **self.wie(), sigmas=self.PLAN)
        self.assertGreater(np.abs(np.array(anders.video_latent - aus.video_latent))[:, : F * H * W].max(), 1e-2)

    def test_mit_ton(self):
        from ltx_core_mlx.utils.positions import compute_audio_positions

        ton = create_noised_state(base_shape=(1, 5, 128), conditionings=[], spatial_dims=(F, H, W), positions=compute_audio_positions(5), seed=2, sigma=self.PLAN[0], dtype=mx.float32)
        aus = kern.rauschend(7, **self.wie(ton), sigmas=self.PLAN)
        self.assertEqual(aus.audio_latent.shape, (1, 5, 128))
        self.assertGreater(float(mx.abs(aus.audio_latent - ton.latent).max()), 1e-3)

    def test_teilplaene_bekommen_verschiedenes_rauschen(self):
        self.assertEqual(len({kern.rauschwert(1, plan) for plan in (kern.VOLL[:2], kern.VOLL[1:], kern.VOLL[5:])}), 3)
        for plan in kern.AB.values():
            kern.rauschwert(1, plan)  # every plan starts on a step of VOLL

    def test_kacheln_rauschen_gemeinsam(self):
        """Noised per tile, the noise would average away in the overlap: the picture would be flatter there."""
        plaene, k = [], object.__new__(kern.Kern)
        k.fassung = "ltx25"
        k.vorbereiten = k._modell = k._text = lambda *_: None
        felder, start = [(0, 2, 0, 16, 0, 20), (0, 2, 0, 16, 12, 32)], mx.zeros((1, 128, 2, 16, 32))
        gesehen = []
        k._stufe = lambda x, frei, h, b, plan, *_, **__: (plaene.append(plan), gesehen.append(np.array(x.astype(mx.float32))), mx.zeros(x.shape))[-1]
        aus = k.kacheln_mischen(start, felder, self.PLAN, text_je=[kern.Text("")] * 2, tiefe_je=[None] * 2, streng_je=[None] * 2, fps=24, seed=1)
        self.assertEqual(plaene, [[s, 0.0] for s in self.PLAN[:-1] for _ in felder])
        for x, sigma in zip(gesehen, [s for s in self.PLAN[:-1] for _ in felder]):
            self.assertAlmostEqual(float(x.std()), sigma, delta=0.02)
            self.assertAlmostEqual(float(x[..., 12:].std()), sigma, delta=0.03)
        self.assertEqual(float(mx.abs(aus).max()), 0)


if __name__ == "__main__":
    unittest.main()
