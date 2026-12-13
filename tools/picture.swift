// 0.20 (wishlist, picture): faces and people in still pictures, and a person cut out of a still, with macOS Vision.
// Free and local. Built and signed with the app by tools/build.py.
//   picture faces <image> [<image>...]   stdout: JSON [{"width","height","faces":[[x,y,w,h]],"people":[[x,y,w,h]]}]
//                                         boxes are 0-1 of the picture from its top left
//   picture person <image> <out.png>      the picture with alpha = the person (accurate person segmentation), same size;
//                                         stdout: "person P" (P = share of the picture that is the person, 0-1)
import Foundation
import Vision
import CoreImage
import CoreImage.CIFilterBuiltins
import ImageIO
import UniformTypeIdentifiers

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
let a = CommandLine.arguments
guard a.count >= 3 else { fail("usage: picture faces image... | picture person image out.png") }
func load(_ p: String) -> CIImage { guard let i = CIImage(contentsOf: URL(fileURLWithPath: p)) else { fail("cannot read \(p)") }; return i }
func box(_ r: CGRect) -> [Double] { [r.minX, 1 - r.maxY, r.width, r.height].map { (Double($0) * 10000).rounded() / 10000 } }

if a[1] == "faces" {
  var all: [[String: Any]] = []
  for p in a[2...] {
    let img = load(p)
    let faces = VNDetectFaceRectanglesRequest(), people = VNDetectHumanRectanglesRequest(); people.upperBodyOnly = false
    do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([faces, people]) } catch { fail("vision: \(error)") }
    all.append(["width": Int(img.extent.width), "height": Int(img.extent.height),
                "faces": (faces.results ?? []).filter { $0.confidence > 0.5 }.map { box($0.boundingBox) },
                "people": (people.results ?? []).filter { $0.confidence > 0.3 }.map { box($0.boundingBox) }])
  }
  let d = try! JSONSerialization.data(withJSONObject: all)
  FileHandle.standardOutput.write(d)
  exit(0)
}
if a[1] == "person" && a.count == 4 {
  let img = load(a[2])
  let req = VNGeneratePersonSegmentationRequest(); req.qualityLevel = .accurate; req.outputPixelFormat = kCVPixelFormatType_OneComponent8
  do { try VNImageRequestHandler(ciImage: img, options: [:]).perform([req]) } catch { fail("vision: \(error)") }
  guard let m = req.results?.first?.pixelBuffer else { fail("no person") }
  var mask = CIImage(cvPixelBuffer: m)
  mask = mask.transformed(by: CGAffineTransform(scaleX: img.extent.width / mask.extent.width, y: img.extent.height / mask.extent.height))
  // share of the picture that is the person
  let small = mask.transformed(by: CGAffineTransform(scaleX: 64 / mask.extent.width, y: 64 / mask.extent.height))
  let ctx = CIContext()
  var px = [UInt8](repeating: 0, count: 64 * 64 * 4)
  ctx.render(small, toBitmap: &px, rowBytes: 64 * 4, bounds: CGRect(x: 0, y: 0, width: 64, height: 64), format: .RGBA8, colorSpace: nil)
  var sum = 0.0; for i in 0..<(64 * 64) { sum += Double(px[i * 4]) / 255 }
  let blend = CIFilter.blendWithMask(); blend.inputImage = img; blend.backgroundImage = CIImage.empty().cropped(to: img.extent); blend.maskImage = mask
  guard let out = blend.outputImage?.cropped(to: img.extent),
        let cg = ctx.createCGImage(out, from: img.extent, format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)),
        let dest = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[3]) as CFURL, UTType.png.identifier as CFString, 1, nil) else { fail("cannot write") }
  CGImageDestinationAddImage(dest, cg, nil)
  if !CGImageDestinationFinalize(dest) { fail("cannot write") }
  print("person \((sum / 4096 * 1000).rounded() / 1000)")
  exit(0)
}
fail("usage: picture faces image... | picture person image out.png")
