// In-between frames with VideoToolbox (Apple, macOS 15.4 and later). Built and called by python/zwischenbilder.py.
// Usage: zwischenbilder WIDTH HEIGHT FACTOR
// Input: per frame 1 byte (0 = continues, otherwise a cut before it) and rgb24. Output: rgb24, FACTOR-1 frames per pair, none across a cut.
import CoreMedia
import CoreVideo
import Foundation
import VideoToolbox

func ende(_ s: String) -> Never { FileHandle.standardError.write(Data((s + "\n").utf8)); exit(1) }

func lies(_ n: Int) -> [UInt8]? {
    var d = [UInt8](repeating: 0, count: n), da = 0
    while da < n {
        let k = d.withUnsafeMutableBytes { read(0, $0.baseAddress! + da, n - da) }
        if k <= 0 { if da > 0 { ende("input breaks off in the middle of a frame") }; return nil }
        da += k
    }
    return d
}

func schreibe(_ d: [UInt8]) {
    var da = 0
    while da < d.count {
        let k = d.withUnsafeBytes { write(1, $0.baseAddress! + da, d.count - da) }
        if k <= 0 { ende("output closed") }
        da += k
    }
}

func vorrat(_ roh: [String: Any]) -> CVPixelBufferPool {
    var a = roh, p: CVPixelBufferPool?
    a[kCVPixelBufferPixelFormatTypeKey as String] = kCVPixelFormatType_64RGBAHalf
    CVPixelBufferPoolCreate(nil, nil, a as CFDictionary, &p)
    return p ?? { ende("no frame buffer") }()
}

func bild(_ v: CVPixelBufferPool, _ zeit: Int) -> VTFrameProcessorFrame {
    var p: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, v, &p)
    guard let p, let f = VTFrameProcessorFrame(buffer: p, presentationTimeStamp: CMTime(value: CMTimeValue(zeit), timescale: 1000)) else { ende("no frame buffer") }
    CVBufferSetAttachment(p, kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2, .shouldPropagate)
    CVBufferSetAttachment(p, kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2, .shouldPropagate)
    return f
}

/// Position of the frame on the canvas. Below 1024x576 VideoToolbox computes ghost images, portrait format has a distorted flow grid:
/// small frames get a border made of their edge pixels, portrait frames are turned sideways.
struct Lage {
    let b: Int, h: Int, quer: Bool, B: Int, H: Int, links: Int, oben: Int
    init(_ b: Int, _ h: Int) {
        (self.b, self.h, quer) = (b, h, h > b)
        let (lang, kurz) = (max(b, h), min(b, h))
        (B, H) = (max(1152, lang + lang % 2), max(768, kurz + kurz % 2))
        (links, oben) = ((B - lang) / 2, (H - kurz) / 2)
    }
}

let stufen = (0 ..< 256).map { Float16(Float($0) / 255) }

/// The values stay as they are in the video (Rec.709 curve, 0 to 1). VideoToolbox does not convert them.
func hinein(_ d: [UInt8], _ p: CVPixelBuffer, _ l: Lage) {
    CVPixelBufferLockBaseAddress(p, [])
    defer { CVPixelBufferUnlockBaseAddress(p, []) }
    let z = CVPixelBufferGetBaseAddress(p)!, schritt = CVPixelBufferGetBytesPerRow(p)
    let (lang, kurz) = l.quer ? (l.h, l.b) : (l.b, l.h), (dx, dy) = l.quer ? (l.b * 3, 3) : (3, l.b * 3)
    d.withUnsafeBufferPointer { q in
        for y in 0 ..< l.H {
            let r = (z + y * schritt).assumingMemoryBound(to: Float16.self), zeile = min(max(y - l.oben, 0), kurz - 1) * dy
            for x in 0 ..< l.B {
                let i = zeile + min(max(x - l.links, 0), lang - 1) * dx
                for c in 0 ..< 3 { r[x * 4 + c] = stufen[Int(q[i + c])] }
                r[x * 4 + 3] = 1
            }
        }
    }
}

func heraus(_ p: CVPixelBuffer, _ l: Lage) -> [UInt8] {
    CVPixelBufferLockBaseAddress(p, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(p, .readOnly) }
    let z = CVPixelBufferGetBaseAddress(p)!, schritt = CVPixelBufferGetBytesPerRow(p)
    let (lang, kurz) = l.quer ? (l.h, l.b) : (l.b, l.h), (dx, dy) = l.quer ? (l.b * 3, 3) : (3, l.b * 3)
    var d = [UInt8](repeating: 0, count: l.b * l.h * 3)
    d.withUnsafeMutableBufferPointer { q in
        for y in 0 ..< kurz {
            let r = (z + (y + l.oben) * schritt).assumingMemoryBound(to: Float16.self) + l.links * 4
            for x in 0 ..< lang { for c in 0 ..< 3 { q[y * dy + x * dx + c] = UInt8(max(0, min(255, Float(r[x * 4 + c]) * 255 + 0.5))) } }  // max(0, NaN) is 0
        }
    }
    return d
}

/// Shortly after the start VideoToolbox sometimes returns a broken frame without an error.
/// A real in-between frame is never further from the middle of its neighbours than the neighbours are from each other.
func stimmig(_ z: [UInt8], _ a: [UInt8], _ b: [UInt8]) -> Bool {
    var weg = 0, spanne = 0, n = 0
    for i in stride(from: 0, to: z.count, by: 97) { weg += abs(2 * Int(z[i]) - Int(a[i]) - Int(b[i])); spanne += abs(Int(a[i]) - Int(b[i])); n += 1 }
    return weg <= 2 * spanne + 4 * n
}

@main struct Haupt {
    static func main() async throws {
        let a = CommandLine.arguments.dropFirst().compactMap { Int($0) }
        guard a.count == 3, a[0] > 0, a[1] > 0, a[2] > 1 else { ende("Usage: zwischenbilder WIDTH HEIGHT FACTOR") }
        let (b, h, faktor) = (a[0], a[1], a[2]), l = Lage(b, h)
        // normal instead of quality: measured equally good or better, quality leaves ghost images behind with sequential
        guard VTFrameRateConversionConfiguration.isSupported,
              let k = VTFrameRateConversionConfiguration(frameWidth: l.B, frameHeight: l.H, usePrecomputedFlow: false, qualityPrioritization: .normal, revision: .revision1)
        else { ende("this device cannot compute in-between frames for \(b)x\(h)") }
        let vp = VTFrameProcessor()
        try vp.startSession(configuration: k)
        defer { vp.endSession() }
        let quelle = vorrat(k.sourcePixelBufferAttributes), ziel = vorrat(k.destinationPixelBufferAttributes)
        let phasen = (1 ..< faktor).map { Float($0) / Float(faktor) }

        var alt: ([UInt8], VTFrameProcessorFrame)?, nr = 0, folge = false
        while let kopf = lies(1) {
            guard let d = lies(b * h * 3) else { ende("frame missing") }
            let f = bild(quelle, nr * faktor)
            hinein(d, f.buffer, l)
            if kopf[0] != 0 { (alt, folge) = (nil, false) }
            if let (vorher, v) = alt {
                var fertig: [[UInt8]] = []
                for versuch in 0 ..< 4 {
                    let ziele = (1 ..< faktor).map { bild(ziel, (nr - 1) * faktor + $0) }
                    guard let p = VTFrameRateConversionParameters(sourceFrame: v, nextFrame: f, opticalFlow: nil, interpolationPhase: phasen,
                                                                  submissionMode: folge && versuch == 0 ? .sequential : .random, destinationFrames: ziele) else { ende("parameters rejected") }
                    try await vp.process(parameters: p)
                    fertig = ziele.map { heraus($0.buffer, l) }
                    if fertig.allSatisfy({ stimmig($0, vorher, d) }) { break }
                    if versuch == 3 { ende("frame \(nr): VideoToolbox returns nothing usable") }
                }
                fertig.forEach(schreibe)
                folge = true
            }
            alt = (d, f)
            nr += 1
        }
    }
}
