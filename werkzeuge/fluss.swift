// Motion between consecutive frames with VideoToolbox (Apple, macOS 15.4 and later). Built and called by python/linse.py.
// Usage: fluss WIDTH HEIGHT
// Input: rgb24, frame by frame. Output: once two Int32 (width and height of the grid), then per frame pair first forward,
// then backward, two Float16 (dx, dy) in pixels per grid point.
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

func schreibe(_ p: UnsafeRawBufferPointer) {
    var da = 0
    while da < p.count {
        let k = write(1, p.baseAddress! + da, p.count - da)
        if k <= 0 { ende("output closed") }
        da += k
    }
}

func speicher(_ roh: [String: Any], _ format: OSType) -> CVPixelBuffer {
    var a = roh, p: CVPixelBuffer?, v: CVPixelBufferPool?
    a[kCVPixelBufferPixelFormatTypeKey as String] = format
    CVPixelBufferPoolCreate(nil, nil, a as CFDictionary, &v)
    guard let v else { ende("no frame buffer") }
    CVPixelBufferPoolCreatePixelBuffer(nil, v, &p)
    return p ?? { ende("no frame buffer") }()
}

let stufen = (0 ..< 256).map { Float16(Float($0) / 255) }

func hinein(_ d: [UInt8], _ p: CVPixelBuffer, _ b: Int, _ h: Int) {
    CVPixelBufferLockBaseAddress(p, [])
    defer { CVPixelBufferUnlockBaseAddress(p, []) }
    let z = CVPixelBufferGetBaseAddress(p)!, schritt = CVPixelBufferGetBytesPerRow(p)
    d.withUnsafeBufferPointer { q in
        for y in 0 ..< h {
            let r = (z + y * schritt).assumingMemoryBound(to: Float16.self)
            for x in 0 ..< b {
                let i = (y * b + x) * 3
                r[x * 4] = stufen[Int(q[i])]; r[x * 4 + 1] = stufen[Int(q[i + 1])]; r[x * 4 + 2] = stufen[Int(q[i + 2])]; r[x * 4 + 3] = 1
            }
        }
    }
}

func heraus(_ p: CVPixelBuffer) {
    CVPixelBufferLockBaseAddress(p, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(p, .readOnly) }
    let z = CVPixelBufferGetBaseAddress(p)!, schritt = CVPixelBufferGetBytesPerRow(p), b = CVPixelBufferGetWidth(p)
    for y in 0 ..< CVPixelBufferGetHeight(p) { schreibe(UnsafeRawBufferPointer(start: z + y * schritt, count: b * 4)) }
}

@main struct Haupt {
    static func main() async throws {
        let a = CommandLine.arguments.dropFirst().compactMap { Int($0) }
        guard a.count == 2, a[0] > 0, a[1] > 0 else { ende("Usage: fluss WIDTH HEIGHT") }
        let (b, h) = (a[0], a[1])
        guard VTOpticalFlowConfiguration.isSupported,
              let k = VTOpticalFlowConfiguration(frameWidth: b, frameHeight: h, qualityPrioritization: .normal, revision: .revision1)
        else { ende("this device cannot compute optical flow for \(b)x\(h)") }
        let vp = VTFrameProcessor()
        try vp.startSession(configuration: k)
        defer { vp.endSession() }
        let zwei = kCVPixelFormatType_TwoComponent16Half
        let hin = speicher(k.destinationPixelBufferAttributes, zwei), her = speicher(k.destinationPixelBufferAttributes, zwei)
        [Int32(CVPixelBufferGetWidth(hin)), Int32(CVPixelBufferGetHeight(hin))].withUnsafeBytes(schreibe)
        let puffer = (0 ..< 2).map { _ in speicher(k.sourcePixelBufferAttributes, kCVPixelFormatType_64RGBAHalf) }
        for p in puffer { // without colour tags VideoToolbox converts
            CVBufferSetAttachment(p, kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2, .shouldPropagate)
            CVBufferSetAttachment(p, kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2, .shouldPropagate)
        }
        let zeit = { (n: Int) in CMTime(value: CMTimeValue(n), timescale: 24) }
        var nr = 0
        while let d = lies(b * h * 3) {
            hinein(d, puffer[nr % 2], b, h)
            if nr > 0 {
                guard let v = VTFrameProcessorFrame(buffer: puffer[(nr + 1) % 2], presentationTimeStamp: zeit(nr - 1)),
                      let n = VTFrameProcessorFrame(buffer: puffer[nr % 2], presentationTimeStamp: zeit(nr)),
                      let fluss = VTFrameProcessorOpticalFlow(forwardFlow: hin, backwardFlow: her),
                      let p = VTOpticalFlowParameters(sourceFrame: v, nextFrame: n, submissionMode: .random, destinationOpticalFlow: fluss) else { ende("parameters rejected") }
                try await vp.process(parameters: p)
                heraus(hin); heraus(her)
            }
            nr += 1
        }
    }
}
