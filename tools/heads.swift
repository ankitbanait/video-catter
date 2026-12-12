// 0.16.1 (P3 / P4): finds people, faces and body poses with macOS Vision, a few times a second, for head lock and
// for layers that follow a head. Free and local.
//   heads <video> <start seconds> <end seconds> <samples per second>
// stdout: one JSON object {"width","height","frames":[{"t","people":[[x,y,w,h]],"faces":[[x,y,w,h]],"poses":[[[x,y]|null x6]]}]}
// All boxes are 0-1 of the picture as it is shown, from its top left. A pose lists nose, left eye, right eye, left ear,
// right ear and neck (null when not seen). stderr: "frame N" now and then. Built and signed with the app by tools/build.py.
import Foundation
import AVFoundation
import Vision
import CoreImage

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
let a = CommandLine.arguments
guard a.count == 5, let start = Double(a[2]), let end = Double(a[3]), let rate = Double(a[4]), end > start, start >= 0, end - start <= 600, rate >= 1, rate <= 30
else { fail("usage: heads video start end rate") }
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
guard let track = asset.tracks(withMediaType: .video).first else { fail("no video") }
let t = track.preferredTransform
let orient: CGImagePropertyOrientation =
  (t.b == 1 && t.c == -1) ? .right : (t.b == -1 && t.c == 1) ? .left : (t.a == -1 && t.d == -1) ? .down : .up
let nat = track.naturalSize
let shown = (orient == .right || orient == .left) ? CGSize(width: nat.height, height: nat.width) : nat

guard let reader = try? AVAssetReader(asset: asset) else { fail("cannot read") }
reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), end: CMTime(seconds: end, preferredTimescale: 600))
let out = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
out.alwaysCopiesSampleData = false
reader.add(out)
guard reader.startReading() else { fail("cannot start reading") }

// Vision's boxes start at the bottom left; ours start at the top left.
func box(_ r: CGRect) -> [Double] { [r.minX, 1 - r.maxY, r.width, r.height].map { (Double($0) * 10000).rounded() / 10000 } }
func pt(_ p: VNRecognizedPoint?) -> Any { guard let p = p, p.confidence > 0.3 else { return NSNull() }; return [(Double(p.location.x) * 10000).rounded() / 10000, (Double(1 - p.location.y) * 10000).rounded() / 10000] }

var frames: [[String: Any]] = []
var next = start, n = 0
while let sb = out.copyNextSampleBuffer() {
  let time = CMSampleBufferGetPresentationTimeStamp(sb).seconds
  if time + 0.0005 < next { continue }
  next += 1 / rate
  guard let pb = CMSampleBufferGetImageBuffer(sb) else { continue }
  autoreleasepool {
    let img = CIImage(cvPixelBuffer: pb).oriented(orient)
    let people = VNDetectHumanRectanglesRequest(); people.upperBodyOnly = false
    let faces = VNDetectFaceRectanglesRequest()
    let poses = VNDetectHumanBodyPoseRequest()
    do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([people, faces, poses]) } catch { fail("vision: \(error)") }
    var f: [String: Any] = ["t": (time * 1000).rounded() / 1000]
    f["people"] = (people.results ?? []).filter { $0.confidence > 0.3 }.map { box($0.boundingBox) }
    f["faces"] = (faces.results ?? []).map { box($0.boundingBox) }
    f["poses"] = (poses.results ?? []).map { o -> [Any] in
      let p = try? o.recognizedPoints(.all)
      return [pt(p?[.nose]), pt(p?[.leftEye]), pt(p?[.rightEye]), pt(p?[.leftEar]), pt(p?[.rightEar]), pt(p?[.neck])]
    }
    frames.append(f)
  }
  n += 1
  if n % 10 == 0 { FileHandle.standardError.write("frame \(n)\n".data(using: .utf8)!) }
}
if reader.status == .failed { fail("read failed") }
let json: [String: Any] = ["width": Double(shown.width), "height": Double(shown.height), "frames": frames]
guard let data = try? JSONSerialization.data(withJSONObject: json) else { fail("json") }
FileHandle.standardOutput.write(data)
