# Third-party models and components

As of 27 December 2026. Compiled from the model cards, the license files and the package metadata of the installed environments. This is not legal advice. Read the original texts before you redistribute anything.

regie itself is licensed under [Apache-2.0](LICENSE), see also [NOTICE](NOTICE).

**Model weights are not included.** The scripts in `werkzeuge/` download them from their providers onto your machine, and each keeps its own license. Without further options these are LTX-2.5 with depth control, the depth model of the acceptance check, and Kimodo. Wan with taehv, and LTX-2.3 with Gemma, only come if you name them.

## Models (downloaded, not included)

| Model (downloaded from) | What for | License | Note |
|---|---|---|---|
| [LTX-2.5, 8 bit for MLX](https://huggingface.co/dgrauet/ltx-2.5-mlx-q8), converted from [Lightricks/LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5), with its own text model based on Gemma 4 | video | LTX-2.x Community License | needs a Hugging Face account and consent, see below |
| [LTX-2.3, 8 bit for MLX](https://huggingface.co/dgrauet/ltx-2.3-mlx-q8), converted from [Lightricks/LTX-2.3](https://huggingface.co/Lightricks/LTX-2.3) | optional: video in the profile `ltx23` and in the slots `schnell` and `voll` | [LTX-2 Community License](https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2) | see below |
| [LTX-2.3 IC-LoRA Union Control](https://huggingface.co/Lightricks/LTX-2.3-22b-IC-LoRA-Union-Control) | depth control, also for LTX-2.5 | LTX-2 Community License | see below |
| [Gemma 3 12B IT, 4 bit](https://huggingface.co/mlx-community/gemma-3-12b-it-4bit), converted from Google | text understanding for LTX-2.3 | [Gemma Terms of Use](https://ai.google.dev/gemma/terms) | not an open source license, with use restrictions that travel along when you pass it on |
| [FastMetal-5B-QAD](https://huggingface.co/FastVideo/FastMetal-5B-QAD) by FastVideo, from [Wan 2.2 TI2V 5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B), with the text model UMT5-XXL | optional: surface, in the light profile the whole video | Apache-2.0 according to the model card | |
| [taehv](https://github.com/madebyollin/taehv) (`taew2_2`, `taew2_2_super`), Copyright (c) 2025 Ollin Boer Bohan | small encoder and decoder for Wan | MIT | its `LICENSE` is downloaded along, keep the credit |
| [Depth Anything V2 Small for Core ML](https://huggingface.co/apple/coreml-depth-anything-v2-small), converted by Apple | acceptance check: measures the depth of the finished video | Apache-2.0 | only the Small version, the larger ones may not be used commercially |
| [Kimodo SOMA RP v1.2](https://huggingface.co/nvidia/Kimodo-SOMA-RP-v1.2) | motion | [NVIDIA Open Model License](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/) | when you pass it on, include the agreement and the notice |
| [Qwen3-Embedding-0.6B](https://huggingface.co/Qwen/Qwen3-Embedding-0.6B) | text for Kimodo | Apache-2.0 | |
| [Kimodo-Qwen adapter](https://huggingface.co/ubaada/kimodo-qwen3-0.6b-adapter) by Ubaada | connects Qwen with Kimodo | Apache-2.0 according to the model card | **unclear:** distilled from Llama 3 representations. Whether the [Llama 3 terms](https://huggingface.co/meta-llama/Meta-Llama-3-8B-Instruct/blob/main/LICENSE) reach through is not settled, says `ATTRIBUTION.md` of kimodo-mlx |
| Skeleton data from [nv-tlabs/kimodo](https://github.com/nv-tlabs/kimodo) | building the figures | Apache-2.0 | |

### LTX

Read in December 2026: the [LTX-2 Community License](https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2) (5 January 2026, covers LTX-2.3), the [LTX-2.x Community License](https://github.com/Lightricks/LTX-2/blob/main/LICENSE-2_x) (11 August 2026, amended 11 November 2026, covers LTX-2.5; the download may still carry the August version) and the [questions and answers by Lightricks](https://ltx.io/model/license). Both licenses agree on these points:

- **Free below 10 million US dollars of yearly revenue**, also for commercial use. Entities at or above that need a paid license (section 2).
- **No competing product.** Attachment A, item 20 forbids using LTX "in any product, service, or application that directly competes with Licensor's commercial products or services, or is designed to replace or substitute Licensor's offerings in the market, without obtaining a separate commercial license". According to Lightricks this also holds for free products, and Lightricks offers a free Mac app of its own, [LTX Desktop](https://ltx.io/ltx-desktop). Whether an open tool like regie, which only downloads the weights for you, falls under this has not been confirmed by Lightricks. If you build a product on regie with LTX, clear this for yourself.
- **Say that it is machine-generated.** Whoever spreads videos must state clearly that they are machine-generated (Attachment A, item 5).
- **Passing LTX on** and offering it on a server is allowed under the conditions of the license (section 3).
- **Fine-tunes stay under the LTX license.** Changed weights, and models trained on LTX output in order to behave like it, count as derivatives. For commercial use, item 18 also restricts training other models with it.

LTX-2.5 adds:

- You follow the AI rules of your country yourself, including labelling, and indemnify Lightricks if somebody raises claims because of it (section 6).
- Watermarks, provenance data and other marks must not be removed or switched off (section 6 and Attachment A, item 19). The MLX package used here contains none, and regie switched nothing off.

The regie code can carry its own license because it does not contain the weights. That is my own reading. Without LTX, the slot `leicht` works with Wan alone.

## Code and data in this repository

| Component | License |
|---|---|
| [Blockout](https://github.com/wassermanproductions/blockout) by Sam Wasserman (wassermanproductions.com), in `vendor/blockout`, only the files in use, those unchanged | Apache-2.0. `LICENSE` and `NOTICE` there stay, the credit is required |
| `python/wan.py`: network and schedule after [FastVideo](https://github.com/hao-ai-lab/FastVideo), image part after [Wan2.2](https://github.com/Wan-Video/Wan2.2), small encoder after [taehv](https://github.com/madebyollin/taehv) | [Apache-2.0](licenses/FastVideo-Apache-2.0.txt), [Apache-2.0](licenses/Wan2.2-Apache-2.0.txt), [MIT](licenses/taehv-MIT.txt), Copyright (c) 2025 Ollin Boer Bohan |
| Everything in `vorrat/` (things, skies, surfaces, bodies, clothes) | source, author and license per file in [`vorrat/QUELLEN.md`](vorrat/QUELLEN.md), generated from the json files next to them (`node werkzeuge/quellen.mjs`). Almost everything is CC0 or my own, exceptions in the next lines |
| of these, the skeleton: [SOMA-X](https://github.com/NVlabs/SOMA-X), Copyright (c) 2026 NVIDIA CORPORATION & AFFILIATES | [Apache-2.0](licenses/SOMA-X-Apache-2.0.txt) |
| of these, body shapes: computed with [Anny](https://github.com/naver/anny), Copyright (C) 2025 NAVER Corporation | code [Apache-2.0](licenses/Anny-Apache-2.0.txt), data CC0 |
| of these, the branch skeletons of trees and bushes: made with [ez-tree](https://github.com/dgreenheck/ez-tree), Copyright (c) 2024 Daniel Greenheck | [MIT](licenses/ez-tree-MIT.txt) |
| Colour tables in `looks/*.cube` | my own, from formulas in `python/looks.py` |
| Pictures in `media/` | made with regie. The painted halves are AI-generated with LTX-2.5 |

## Packages, downloaded during setup

| Package | What for | License |
|---|---|---|
| [three](https://threejs.org) | 3D in the engine | MIT |
| [esbuild](https://github.com/evanw/esbuild) | bundles the stage | MIT |
| [playwright-core](https://playwright.dev) | controls the browser | Apache-2.0 |
| [Chromium](https://www.chromium.org) (headless shell) | renders the engine pictures | BSD-3-Clause and many more, the list comes with the browser |
| [ltx-2-mlx](https://github.com/dgrauet/ltx-2-mlx) (`ltx-core-mlx`, `ltx-pipelines-mlx`) | LTX on the Mac | MIT (only the code, weights see above) |
| [kimodo-mlx](https://github.com/ch1ppyone/kimodo-mlx) | Kimodo on the Mac | MIT and Apache-2.0. The Blender add-on (GPL-3.0) is not included |
| [MLX, MLX-LM](https://github.com/ml-explore/mlx) | computing on the Apple chip | MIT |
| mlx-arsenal | needed by ltx-2-mlx | Apache-2.0 |
| [PyObjC](https://github.com/ronaldoussoren/pyobjc) | access to Apple Vision | MIT |
| NumPy, SciPy | computing | BSD-3-Clause with further parts |
| Pillow | images | MIT-CMU |
| Transformers, Hugging Face Hub, Tokenizers, Safetensors | loading models | Apache-2.0 |
| certifi, tqdm | helpers | MPL-2.0 (tqdm also MIT) |

The other Python packages that come along report MIT, BSD, Apache-2.0, ISC or PSF. Complete per environment: `.venv*/lib/python*/site-packages/*.dist-info`. This comes from the package metadata and was not checked one by one.

## Tools, installed separately and called as their own programs

| Tool | License |
|---|---|
| [FFmpeg](https://ffmpeg.org) with [x264](https://www.videolan.org/developers/x264.html) | LGPL or GPL depending on the build; the Homebrew build with x264 is GPL |
| [Node.js](https://nodejs.org) | MIT |
| [uv](https://github.com/astral-sh/uv) | MIT or Apache-2.0 |
| [CPython](https://www.python.org) (downloaded by uv) | PSF |
| Apple Vision (part of macOS) | macOS terms |
