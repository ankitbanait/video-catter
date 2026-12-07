// Cut a person out of a video with macOS Vision person segmentation (accurate quality). Free and local.
//   cutout <video> <start seconds> <end seconds> <longest side>
// Writes raw BGRA frames (straight alpha: the colour untouched, alpha = the person) to stdout, for FFmpeg to encode.
// stderr: "size W H FPS" first, then "frame N" now and then, then "done N person P" (P = frames with a person). Built and signed with the app by tools/build.py.
import Foundation
import AVFoundation
import Vision
import CoreImage

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
let a = CommandLine.arguments
guard a.count == 5, let start = Double(a[2]), let end = Double(a[3]), let side = Int(a[4]), end > start, start >= 0, side >= 64, side <= 4096
else { fail("usage: cutout video start end longest-side") }
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
guard let track = asset.tracks(withMediaType: .video).first else { fail("no video") }

// The picture as it is shown (phone videos are often stored sideways with a rotation flag).
let t = track.preferredTransform
let orient: CGImagePropertyOrientation =
  (t.b == 1 && t.c == -1) ? .right : (t.b == -1 && t.c == 1) ? .left : (t.a == -1 && t.d == -1) ? .down : .up
let nat = track.naturalSize
let shown = (orient == .right || orient == .left) ? CGSize(width: nat.height, height: nat.width) : nat
let k = min(1.0, Double(side) / Double(max(shown.width, shown.height)))
let W = max(2, Int((Double(shown.width) * k / 2).rounded()) * 2), H = max(2, Int((Double(shown.height) * k / 2).rounded()) * 2)
let fps = track.nominalFrameRate > 0 ? Double(track.nominalFrameRate) : 30

guard let reader = try? AVAssetReader(asset: asset) else { fail("cannot read") }
reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), end: CMTime(seconds: end, preferredTimescale: 600))
let out = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
out.alwaysCopiesSampleData = false
reader.add(out)
guard reader.startReading() else { fail("cannot start reading") }
FileHandle.standardError.write("size \(W) \(H) \(fps)\n".data(using: .utf8)!)

let req = VNGeneratePersonSegmentationRequest()
req.qualityLevel = .accurate
req.outputPixelFormat = kCVPixelFormatType_OneComponent8
let ctx = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])
let rgba = UnsafeMutablePointer<UInt8>.allocate(capacity: W * H * 4)
let mask = UnsafeMutablePointer<UInt8>.allocate(capacity: W * H)
let stdout = FileHandle.standardOutput
var n = 0, seen = 0

func fit(_ img: CIImage) -> CIImage {
  let e = img.extent
  return img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY))
    .transformed(by: CGAffineTransform(scaleX: CGFloat(W) / e.width, y: CGFloat(H) / e.height))
}
let box = CGRect(x: 0, y: 0, width: W, height: H)
while let sb = out.copyNextSampleBuffer() {
  guard let pb = CMSampleBufferGetImageBuffer(sb) else { continue }
  let frame = CIImage(cvPixelBuffer: pb).oriented(orient)
  autoreleasepool {
    do { try VNImageRequestHandler(ciImage: frame, options: [:]).perform([req]) } catch { fail("vision: \(error)") }
    ctx.render(fit(frame), toBitmap: rgba, rowBytes: W * 4, bounds: box, format: .BGRA8, colorSpace: nil)
    if let m = req.results?.first?.pixelBuffer {
      ctx.render(fit(CIImage(cvPixelBuffer: m)), toBitmap: mask, rowBytes: W, bounds: box, format: .L8, colorSpace: nil)
    } else { mask.initialize(repeating: 0, count: W * H) }
    var cover = 0
    for i in 0..<(W * H) { let m = mask[i]; rgba[i * 4 + 3] = m; if m > 127 { cover += 1 } }
    if cover * 200 > W * H { seen += 1 }   // a person covers more than 0.5% of the frame
    stdout.write(Data(bytesNoCopy: rgba, count: W * H * 4, deallocator: .none))
  }
  n += 1
  if n % 10 == 0 { FileHandle.standardError.write("frame \(n)\n".data(using: .utf8)!) }
}
if reader.status == .failed { fail("read failed: \(reader.error?.localizedDescription ?? "")") }
FileHandle.standardError.write("done \(n) person \(seen)\n".data(using: .utf8)!)
