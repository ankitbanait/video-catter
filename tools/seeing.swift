// 0.20 (analysis): what an assistant cannot see or hear, worked out on this Mac with Vision and SoundAnalysis.
//   seeing faces <video> <samples per second> <max seconds>
//     stdout {"width","height","frames":[{"t","people":n,"faces":[[x,y,w,h,yaw,pitch,quality]]}]}
//     yaw and pitch in radians (0 looks straight at the camera), null when Vision gives none.
//   seeing people <video> <samples per second> <max seconds> <crop folder>
//     stdout {"width","height","people":[{"t","box":[x,y,w,h],"conf","print":[floats],"colour":[r,g,b],"crop":"name.jpg"}]}
//     print: Vision image feature print of the person crop. colour: mean colour of the middle of the body (0-255).
//   seeing sounds <audio file>
//     stdout {"labels":[known label ids],"windows":[{"t","d","c":{label: confidence}}]}
// Boxes are 0-1 of the picture as it is shown (rotation applied), from its top left. Built and signed by tools/build.py.
import Foundation
import AVFoundation
import Vision
import CoreImage
import SoundAnalysis

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
func emit(_ o: Any) { guard let d = try? JSONSerialization.data(withJSONObject: o) else { fail("json") }; FileHandle.standardOutput.write(d) }
func r4(_ x: Double) -> Double { (x * 10000).rounded() / 10000 }
let a = CommandLine.arguments
guard a.count >= 3 else { fail("usage: seeing faces|people|sounds ...") }

// Reads frames of a video at a steady rate, with the rotation flag applied.
func frames(_ file: String, _ rate: Double, _ maxSeconds: Double, _ each: (Double, CIImage) -> Void) -> CGSize {
  let asset = AVURLAsset(url: URL(fileURLWithPath: file))
  guard let track = asset.tracks(withMediaType: .video).first else { fail("no video") }
  let t = track.preferredTransform
  let orient: CGImagePropertyOrientation =
    (t.b == 1 && t.c == -1) ? .right : (t.b == -1 && t.c == 1) ? .left : (t.a == -1 && t.d == -1) ? .down : .up
  let nat = track.naturalSize
  let shown = (orient == .right || orient == .left) ? CGSize(width: nat.height, height: nat.width) : nat
  guard let reader = try? AVAssetReader(asset: asset) else { fail("cannot read") }
  reader.timeRange = CMTimeRange(start: .zero, end: CMTime(seconds: maxSeconds, preferredTimescale: 600))
  // small frames are enough for Vision and much quicker to read
  let scale = min(1.0, 640.0 / Double(max(nat.width, nat.height)))
  let out = AVAssetReaderTrackOutput(track: track, outputSettings: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: Int((Double(nat.width) * scale / 2).rounded() * 2),
    kCVPixelBufferHeightKey as String: Int((Double(nat.height) * scale / 2).rounded() * 2)])
  out.alwaysCopiesSampleData = false
  reader.add(out)
  guard reader.startReading() else { fail("cannot start reading") }
  var next = 0.0
  while let sb = out.copyNextSampleBuffer() {
    let time = CMSampleBufferGetPresentationTimeStamp(sb).seconds
    if time + 0.0005 < next { continue }
    next = max(next + 1 / rate, time)
    guard let pb = CMSampleBufferGetImageBuffer(sb) else { continue }
    autoreleasepool { each(time, CIImage(cvPixelBuffer: pb).oriented(orient)) }
  }
  if reader.status == .failed { fail("read failed") }
  return shown
}
func box(_ r: CGRect) -> [Double] { [r.minX, 1 - r.maxY, r.width, r.height].map { r4(Double($0)) } }

let mode = a[1]
if mode == "faces" {
  guard a.count == 5, let rate = Double(a[3]), let most = Double(a[4]), rate > 0, rate <= 30, most > 0 else { fail("usage: seeing faces video rate max") }
  var list: [[String: Any]] = []
  let size = frames(a[2], rate, most) { time, img in
    let people = VNDetectHumanRectanglesRequest(); people.upperBodyOnly = false
    let faces = VNDetectFaceRectanglesRequest()
    if #available(macOS 12.0, *) { faces.revision = VNDetectFaceRectanglesRequestRevision3 }
    let quality = VNDetectFaceCaptureQualityRequest()
    do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([people, faces, quality]) } catch { return }
    let q = quality.results ?? []
    let fs: [[Any]] = (faces.results ?? []).map { f in
      var row: [Any] = box(f.boundingBox)
      row.append(f.yaw.map { r4($0.doubleValue) } ?? NSNull())
      if #available(macOS 12.0, *) { row.append(f.pitch.map { r4($0.doubleValue) } ?? NSNull()) } else { row.append(NSNull()) }
      let match = q.min(by: { abs($0.boundingBox.midX - f.boundingBox.midX) + abs($0.boundingBox.midY - f.boundingBox.midY) < abs($1.boundingBox.midX - f.boundingBox.midX) + abs($1.boundingBox.midY - f.boundingBox.midY) })
      row.append(match?.faceCaptureQuality.map { r4(Double($0)) } ?? NSNull())
      return row
    }
    list.append(["t": r4(time), "people": (people.results ?? []).filter { $0.confidence > 0.4 }.count, "faces": fs])
  }
  emit(["width": Double(size.width), "height": Double(size.height), "frames": list])
} else if mode == "people" {
  guard a.count == 6, let rate = Double(a[3]), let most = Double(a[4]), rate > 0, rate <= 10, most > 0 else { fail("usage: seeing people video rate max folder") }
  let folder = URL(fileURLWithPath: a[5])
  let ctx = CIContext(options: [.useSoftwareRenderer: false])
  var list: [[String: Any]] = []
  var n = 0
  let size = frames(a[2], rate, most) { time, img in
    let people = VNDetectHumanRectanglesRequest(); people.upperBodyOnly = false
    do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([people]) } catch { return }
    let ext = img.extent
    for p in (people.results ?? []) where p.confidence > 0.5 && p.boundingBox.height > 0.12 {
      let b = p.boundingBox
      let r = CGRect(x: ext.minX + b.minX * ext.width, y: ext.minY + b.minY * ext.height, width: b.width * ext.width, height: b.height * ext.height).integral.intersection(ext)
      if r.width < 24 || r.height < 48 { continue }
      let crop = img.cropped(to: r).transformed(by: CGAffineTransform(translationX: -r.minX, y: -r.minY))
      let fp = VNGenerateImageFeaturePrintRequest()
      do { try VNImageRequestHandler(ciImage: crop, options: [:]).perform([fp]) } catch { continue }
      guard let obs = fp.results?.first else { continue }
      var print: [Double] = []
      obs.data.withUnsafeBytes { raw in
        if obs.elementType == .float { for v in raw.bindMemory(to: Float.self) { print.append(r4(Double(v))) } }
        else if obs.elementType == .double { for v in raw.bindMemory(to: Double.self) { print.append(r4(v)) } }
      }
      // clothing: the chest (between 22% and 50% of the height from the top, the central 40% across)
      let torso = CGRect(x: r.minX + r.width * 0.3, y: r.minY + r.height * 0.5, width: r.width * 0.4, height: r.height * 0.28)
      var colour: [Double] = [0, 0, 0]
      if let avg = CIFilter(name: "CIAreaAverage", parameters: [kCIInputImageKey: img, kCIInputExtentKey: CIVector(cgRect: torso)])?.outputImage {
        var px = [UInt8](repeating: 0, count: 4)
        ctx.render(avg, toBitmap: &px, rowBytes: 4, bounds: CGRect(x: 0, y: 0, width: 1, height: 1), format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
        colour = [Double(px[0]), Double(px[1]), Double(px[2])]
      }
      n += 1
      let name = "p\(n).jpg"
      let k = min(1.0, 200.0 / Double(r.height))
      let small = crop.transformed(by: CGAffineTransform(scaleX: k, y: k))
      if let cs = CGColorSpace(name: CGColorSpace.sRGB) {
        try? ctx.writeJPEGRepresentation(of: small, to: folder.appendingPathComponent(name), colorSpace: cs, options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.8])
      }
      list.append(["t": r4(time), "box": box(b), "conf": r4(Double(p.confidence)), "print": print, "colour": colour, "crop": name])
    }
  }
  emit(["width": Double(size.width), "height": Double(size.height), "people": list])
} else if mode == "sounds" {
  guard a.count == 3 else { fail("usage: seeing sounds file") }
  final class Watch: NSObject, SNResultsObserving {
    var windows: [[String: Any]] = []
    var failed: String? = nil
    let keep: Set<String>
    init(_ keep: Set<String>) { self.keep = keep }
    func request(_ request: SNRequest, didProduce result: SNResult) {
      guard let r = result as? SNClassificationResult else { return }
      var c: [String: Double] = [:]
      for x in r.classifications where keep.contains(x.identifier) && x.confidence >= 0.05 { c[x.identifier] = r4(x.confidence) }
      windows.append(["t": r4(r.timeRange.start.seconds), "d": r4(r.timeRange.duration.seconds), "c": c])
    }
    func request(_ request: SNRequest, didFailWithError error: Error) { failed = "\(error)" }
    func requestDidComplete(_ request: SNRequest) {}
  }
  guard #available(macOS 12.0, *) else { fail("needs macOS 12") }
  let req: SNClassifySoundRequest
  do { req = try SNClassifySoundRequest(classifierIdentifier: .version1) } catch { fail("no classifier: \(error)") }
  req.windowDuration = CMTime(seconds: 1.5, preferredTimescale: 1000)
  req.overlapFactor = 0.5
  let known = Set(req.knownClassifications)
  let wanted: Set<String> = ["laughter", "giggling", "chuckle_chortle", "belly_laugh", "applause", "cheering", "crowd", "clapping", "shout", "yell", "whoop", "speech", "music", "screaming", "battle_cry", "children_shouting"]
  let w = Watch(wanted.intersection(known))
  let an: SNAudioFileAnalyzer
  do { an = try SNAudioFileAnalyzer(url: URL(fileURLWithPath: a[2])) } catch { fail("cannot open sound: \(error)") }
  do { try an.add(req, withObserver: w) } catch { fail("cannot analyse: \(error)") }
  an.analyze()
  if let f = w.failed { fail(f) }
  emit(["labels": Array(wanted.intersection(known)).sorted(), "windows": w.windows])
} else { fail("unknown mode") }
