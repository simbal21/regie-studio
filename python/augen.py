"""What can really be seen in the frames? Depth, people, pose, hands, faces. Runs on the Neural Engine, the GPU stays free. Runs in .venv-video.

Points and boxes are fractions of the frame, origin top left.
"""

from pathlib import Path

import CoreML
import numpy as np
import objc
import Quartz
import Vision
from Foundation import NSURL, NSData
from PIL import Image

import speicher

MODELL = Path(__file__).resolve().parent.parent / "modelle/depth-anything-v2-small"
FARBE = Quartz.CGColorSpaceCreateWithName(Quartz.kCGColorSpaceSRGB)
GELENKE = {"nase": "head_joint", "hals": "neck_1_joint", "schulter_l": "left_shoulder_1_joint", "schulter_r": "right_shoulder_1_joint", "ellbogen_l": "left_forearm_joint", "ellbogen_r": "right_forearm_joint",
           "hand_l": "left_hand_joint", "hand_r": "right_hand_joint", "huefte_l": "left_upLeg_joint", "huefte_r": "right_upLeg_joint", "knie_l": "left_leg_joint", "knie_r": "right_leg_joint",
           "fuss_l": "left_foot_joint", "fuss_r": "right_foot_joint"}


def ci(x):
    h, w, _ = x.shape
    r = np.concatenate([x, np.full((h, w, 1), 255, np.uint8)], 2)
    return Quartz.CIImage.imageWithBitmapData_bytesPerRow_size_format_colorSpace_(NSData.dataWithBytes_length_(r.tobytes(), r.nbytes), w * 4, (w, h), Quartz.kCIFormatRGBA8, FARBE)


def feld(pb):
    """CVPixelBuffer as array."""
    Quartz.CVPixelBufferLockBaseAddress(pb, 1)
    h, w, r = Quartz.CVPixelBufferGetHeight(pb), Quartz.CVPixelBufferGetWidth(pb), Quartz.CVPixelBufferGetBytesPerRow(pb)
    art = Quartz.CVPixelBufferGetPixelFormatType(pb).to_bytes(4, "big")
    roh = bytes(Quartz.CVPixelBufferGetBaseAddress(pb).as_buffer(h * r))
    Quartz.CVPixelBufferUnlockBaseAddress(pb, 1)
    if art == b"2C0f":
        return np.frombuffer(roh, np.float32).reshape(h, r // 4)[:, : 2 * w].reshape(h, w, 2)
    typ = {b"L00h": np.float16, b"L008": np.uint8, b"L00f": np.float32}[art]
    return np.frombuffer(roh, typ).reshape(h, r // np.dtype(typ).itemsize)[:, :w]


def kasten(k):
    return [k.origin.x, 1 - k.origin.y - k.size.height, k.size.width, k.size.height]


def fuehre(quelle, anfragen):
    ok, fehler = Vision.VNImageRequestHandler.alloc().initWithCIImage_options_(quelle, None).performRequests_error_(anfragen, None)
    if not ok:
        raise SystemExit(f"Detection failed: {fehler}")


class Augen:
    def __init__(self):
        if grund := speicher.verboten():  # only the main switch, no lock: small, runs on the Neural Engine next to the video model on purpose
            raise SystemExit(f"acceptance check: {grund}")
        paket, fertig = MODELL / "DepthAnythingV2SmallF16.mlpackage", MODELL / "DepthAnythingV2SmallF16.mlmodelc"
        if not fertig.exists():
            if not paket.exists():
                raise SystemExit("Depth model missing: werkzeuge/modelle-laden.sh video")
            import shutil

            neu, fehler = CoreML.MLModel.compileModelAtURL_error_(NSURL.fileURLWithPath_(str(paket)), None)
            if neu is None:
                raise SystemExit(f"Depth model: {fehler}")
            shutil.move(neu.path(), fertig)
        wahl = CoreML.MLModelConfiguration.alloc().init()
        wahl.setComputeUnits_(CoreML.MLComputeUnitsCPUAndNeuralEngine)
        m, fehler = CoreML.MLModel.modelWithContentsOfURL_configuration_error_(NSURL.fileURLWithPath_(str(fertig)), wahl, None)
        if m is None:
            raise SystemExit(f"Depth model: {fehler}")
        self.tiefe = Vision.VNCoreMLModel.modelForMLModel_error_(m, None)[0]

    def bild(self, x):
        with objc.autorelease_pool():
            q = Vision.VNCoreMLRequest.alloc().initWithModel_(self.tiefe)
            q.setImageCropAndScaleOption_(Vision.VNImageCropAndScaleOptionScaleFill)
            neu = lambda n: getattr(Vision, n).alloc().initWithCompletionHandler_(None)
            leute, haltung, haende, gesicht = neu("VNDetectHumanRectanglesRequest"), neu("VNDetectHumanBodyPoseRequest"), neu("VNDetectHumanHandPoseRequest"), neu("VNDetectFaceRectanglesRequest")
            leute.setUpperBodyOnly_(False)
            haende.setMaximumHandCount_(12)
            fuehre(ci(x), [q, leute, haltung, haende, gesicht])

            def punkte(o, gruppe):
                p, _ = o.recognizedPointsForJointsGroupName_error_(gruppe, None)
                return {str(k): [v.location().x, 1 - v.location().y, v.confidence()] for k, v in p.items()}

            koerper = [punkte(o, Vision.VNHumanBodyPoseObservationJointsGroupNameAll) for o in haltung.results()]
            return {
                "tiefe": feld(q.results()[0].pixelBuffer()).astype(np.float32),
                "leute": [[*kasten(r.boundingBox()), r.confidence()] for r in leute.results()],
                "koerper": [{k: p[v] for k, v in GELENKE.items() if v in p} for p in koerper],
                "haende": [{"seite": int(o.chirality()), "sicher": o.confidence(), "punkte": punkte(o, Vision.VNHumanHandPoseObservationJointsGroupNameAll)} for o in haende.results()],
                "gesichter": [[*kasten(r.boundingBox()), r.confidence(), float(r.yaw() or 0)] for r in gesicht.results()],
            }

    def fluesse(self, bilder):
        """For every frame but the first, the shift since the previous one in pixels, (h, w, 2)."""

        def roh(folge):
            q, lauf = Vision.VNTrackOpticalFlowRequest.alloc().initWithCompletionHandler_(None), Vision.VNSequenceRequestHandler.alloc().init()
            for i, x in enumerate(folge):
                with objc.autorelease_pool():
                    ok, fehler = lauf.performRequests_onCIImage_error_([q], ci(x), None)
                    if not ok:
                        raise SystemExit(f"Optical flow failed: {fehler}")
                    if i:
                        yield feld(q.results()[0].pixelBuffer())

        # Vision does not state the scale of its flow, but it is fixed: read it off a known shift
        rausch = np.random.default_rng(0).integers(0, 256, (bilder.shape[1] // 16 + 1, bilder.shape[2] // 16 + 1, 3), np.uint8)
        muster = np.asarray(Image.fromarray(rausch).resize((bilder.shape[2], bilder.shape[1]), Image.Resampling.BICUBIC))
        mass = 12 / float(np.median(next(roh([muster, np.roll(muster, 12, 1)]))[60:-60, 60:-60, 0]))
        for f in roh(bilder):
            yield f * mass

    def etiketten(self, x):
        """What does Vision see in the crop? {word: confidence}, 1303 fixed words, e.g. adult, statue, bicycle."""
        with objc.autorelease_pool():
            q, h = Vision.VNClassifyImageRequest.alloc().initWithCompletionHandler_(None), Vision.VNImageRequestHandler.alloc().initWithCIImage_options_(ci(np.ascontiguousarray(x)), None)
            ok, fehler = h.performRequests_error_([q], None)
            if not ok:
                raise SystemExit(f"Detection failed: {fehler}")
            return {str(o.identifier()): float(o.confidence()) for o in q.results()}

    def abdruck(self, x):
        """Features of a crop, for comparing: same person, same thing?"""
        with objc.autorelease_pool():
            q = Vision.VNGenerateImageFeaturePrintRequest.alloc().init()
            fuehre(ci(x), [q])
            v = np.frombuffer(bytes(q.results()[0].data()), np.float32)
            return v / np.linalg.norm(v)
