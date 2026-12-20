// 0.20 (analysis): what an assistant cannot see or hear, worked out on this Mac with Vision and SoundAnalysis.
//   seeing faces <video> <samples per second> <max seconds>
//     stdout {"width","height","frames":[{"t","people":n,"faces":[[x,y,w,h,yaw,pitch,quality]]}]}
//     yaw and pitch in radians (0 looks straight at the camera), null when Vision gives none.
//   seeing people <video> <samples per second> <max seconds> <crop folder>
//     stdout {"width","height","people":[{"t","box":[x,y,w,h],"conf","print":[floats],"colour":[r,g,b],"crop":"name.jpg"}]}
//     print: Vision image feature print of the person crop. colour: mean colour of the middle of the body (0-255).
//   seeing scenes <video or picture> <t1,t2,...> <folder>
//     stdout {"width","height","looks":[{"t","labels":[[name,confidence]],"people":n,"faces":n,"light":0-1,"hash":"16 hex","thumb":"name.jpg"}]}
//     hash: 8x8 difference hash of the picture, to find shots that look the same.
//   seeing sounds <audio file>  (or: seeing sounds <audio file> all: every sound it knows, at 0.2 and above)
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
guard a.count >= 3 else { fail("usage: seeing faces|people|overlap|scenes|sounds ...") }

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
} else if mode == "overlap" {
  // 0.20 (phase 2 checks): faces and on-screen text in the same frames, to find captions or titles over a face.
  //   seeing overlap <video> <samples per second> <max seconds>
  //   stdout {"width","height","frames":[{"t","faces":[[x,y,w,h]],"texts":[[x,y,w,h]]}]}
  guard a.count == 5, let rate = Double(a[3]), let most = Double(a[4]), rate > 0, rate <= 10, most > 0 else { fail("usage: seeing overlap video rate max") }
  var list: [[String: Any]] = []
  let size = frames(a[2], rate, most) { time, img in
    let faces = VNDetectFaceRectanglesRequest()
    let text = VNRecognizeTextRequest(); text.recognitionLevel = .accurate; text.usesLanguageCorrection = false; text.minimumTextHeight = 0.015
    do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([faces, text]) } catch { return }
    list.append(["t": r4(time), "faces": (faces.results ?? []).filter { $0.confidence > 0.5 }.map { box($0.boundingBox) }, "texts": (text.results ?? []).filter { $0.confidence > 0.3 }.map { box($0.boundingBox) }])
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
} else if mode == "scenes" {
  guard a.count == 5 else { fail("usage: seeing scenes file times folder") }
  let times = a[3].split(separator: ",").compactMap { Double($0) }
  guard !times.isEmpty, times.count <= 4000 else { fail("bad times") }
  let url = URL(fileURLWithPath: a[2]), folder = URL(fileURLWithPath: a[4])
  let ctx = CIContext(options: [.useSoftwareRenderer: false])
  let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
  var list: [[String: Any]] = []
  var size = CGSize.zero
  func look(_ img: CIImage, _ time: Double) {
    let labels = VNClassifyImageRequest(), people = VNDetectHumanRectanglesRequest(), faces = VNDetectFaceRectanglesRequest()
    people.upperBodyOnly = false
    do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([labels, people, faces]) } catch { return }
    let ls: [[Any]] = (labels.results ?? []).filter { $0.hasMinimumRecall(0.01, forPrecision: 0.8) && $0.confidence > 0.1 }.prefix(14).map { [$0.identifier, r4(Double($0.confidence))] }
    // 9 x 8 grey pixels: the light, and whether each is brighter than the one to its right
    let ext = img.extent
    let small = img.transformed(by: CGAffineTransform(translationX: -ext.minX, y: -ext.minY)).transformed(by: CGAffineTransform(scaleX: 72 / ext.width, y: 64 / ext.height))
    var px = [UInt8](repeating: 0, count: 72 * 64 * 4)
    ctx.render(small, toBitmap: &px, rowBytes: 72 * 4, bounds: CGRect(x: 0, y: 0, width: 72, height: 64), format: .RGBA8, colorSpace: rgb)
    var cell = [Double](repeating: 0, count: 72)
    for y in 0..<64 { for x in 0..<72 { let i = (y * 72 + x) * 4; cell[(y / 8) * 9 + x / 8] += (0.2126 * Double(px[i]) + 0.7152 * Double(px[i + 1]) + 0.0722 * Double(px[i + 2])) / 64 } }
    var hash = ""
    for y in 0..<8 { var row = 0; for x in 0..<8 { row = row << 1 | (cell[y * 9 + x] > cell[y * 9 + x + 1] ? 1 : 0) }; hash += String(format: "%02x", row) }
    let name = "s\(list.count + 1).jpg", k = min(1.0, 320.0 / Double(max(ext.width, ext.height)))
    let thumb = img.transformed(by: CGAffineTransform(translationX: -ext.minX, y: -ext.minY)).transformed(by: CGAffineTransform(scaleX: k, y: k))
    try? ctx.writeJPEGRepresentation(of: thumb, to: folder.appendingPathComponent(name), colorSpace: rgb, options: [kCGImageDestinationLossyCompressionQuality as CIImageRepresentationOption: 0.72])
    list.append(["t": r4(time), "labels": ls, "people": (people.results ?? []).filter { $0.confidence > 0.5 }.count, "faces": (faces.results ?? []).count, "light": r4(cell.reduce(0, +) / 72 / 255), "hash": hash, "thumb": name])
  }
  let asset = AVURLAsset(url: url)
  if asset.tracks(withMediaType: .video).first != nil {
    let gen = AVAssetImageGenerator(asset: asset)
    gen.appliesPreferredTrackTransform = true
    gen.maximumSize = CGSize(width: 640, height: 640)
    gen.requestedTimeToleranceBefore = CMTime(seconds: 0.3, preferredTimescale: 600)
    gen.requestedTimeToleranceAfter = CMTime(seconds: 0.3, preferredTimescale: 600)
    if let t = asset.tracks(withMediaType: .video).first { let s = t.naturalSize.applying(t.preferredTransform); size = CGSize(width: abs(s.width), height: abs(s.height)) }
    for t in times { autoreleasepool { if let cg = try? gen.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil) { look(CIImage(cgImage: cg), t) } } }
  } else if let img = CIImage(contentsOf: url, options: [.applyOrientationProperty: true]) {
    size = img.extent.size
    let k = min(1.0, 640.0 / Double(max(img.extent.width, img.extent.height)))
    look(img.transformed(by: CGAffineTransform(scaleX: k, y: k)), 0)
  } else { fail("cannot read") }
  emit(["width": Double(size.width), "height": Double(size.height), "looks": list])
} else if mode == "sounds" {
  guard a.count == 3 || (a.count == 4 && a[3] == "all") else { fail("usage: seeing sounds file") }
  final class Watch: NSObject, SNResultsObserving {
    var windows: [[String: Any]] = []
    var failed: String? = nil
    let keep: Set<String>, least: Double
    init(_ keep: Set<String>, _ least: Double) { self.keep = keep; self.least = least }
    func request(_ request: SNRequest, didProduce result: SNResult) {
      guard let r = result as? SNClassificationResult else { return }
      var c: [String: Double] = [:]
      for x in r.classifications where keep.contains(x.identifier) && x.confidence >= least { c[x.identifier] = r4(x.confidence) }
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
  let all = a.count == 4
  let w = Watch(all ? known : wanted.intersection(known), all ? 0.2 : 0.05)
  let an: SNAudioFileAnalyzer
  do { an = try SNAudioFileAnalyzer(url: URL(fileURLWithPath: a[2])) } catch { fail("cannot open sound: \(error)") }
  do { try an.add(req, withObserver: w) } catch { fail("cannot analyse: \(error)") }
  an.analyze()
  if let f = w.failed { fail(f) }
  emit(["labels": all ? [] : Array(wanted.intersection(known)).sorted(), "windows": w.windows])
} else { fail("unknown mode") }
