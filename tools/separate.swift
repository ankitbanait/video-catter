// 0.23: takes a one-piece picture apart for the Sim Things layers: finds the things in it (macOS Vision, the same engine as
// "Copy Subject" in Photos) and paints over the gap they leave from the rest of the picture. Free and local. Built and signed
// with the app by tools/build.py.
//   separate find <image> <folder> [x y w h]   every thing found as a mask the size of the picture, m0.png, m1.png...
//                                              (inside the box only, when given; 0-1 from the top left).
//                                              stdout: JSON {"width","height","parts":[{"file","box":[x,y,w,h],"share"}]}
//   separate fill <image> <mask.png> <out.png> [avoid.png]
//                                              the picture with the white of the mask painted over from around it, never
//                                              copying from the white of avoid.png (the other things in the picture)
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(2) }
let a = CommandLine.arguments
let srgb = CGColorSpace(name: CGColorSpace.sRGB)!
func load(_ p: String) -> CGImage {
  guard let s = CGImageSourceCreateWithURL(URL(fileURLWithPath: p) as CFURL, nil), let i = CGImageSourceCreateImageAtIndex(s, 0, nil) else { fail("cannot read the picture") }
  return i
}
func rgba(_ i: CGImage) -> [UInt8] {
  var px = [UInt8](repeating: 0, count: i.width * i.height * 4)
  px.withUnsafeMutableBytes { b in
    let c = CGContext(data: b.baseAddress, width: i.width, height: i.height, bitsPerComponent: 8, bytesPerRow: i.width * 4, space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    c.draw(i, in: CGRect(x: 0, y: 0, width: i.width, height: i.height))
  }
  return px
}
func save(_ img: CGImage, _ p: String) {
  guard let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: p) as CFURL, UTType.png.identifier as CFString, 1, nil) else { fail("cannot write") }
  CGImageDestinationAddImage(d, img, nil); if !CGImageDestinationFinalize(d) { fail("cannot write") }
}
func saveGrey(_ g: [UInt8], _ w: Int, _ h: Int, _ p: String) {
  let pr = CGDataProvider(data: Data(g) as CFData)!
  save(CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: w, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0), provider: pr, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!, p)
}

// ---------------------------------------------------------------- find
func find() {
  let img = load(a[2]), W = img.width, H = img.height, dir = URL(fileURLWithPath: a[3])
  var x0 = 0, y0 = 0, w = W, h = H
  if a.count == 8 {
    let v = a[4...7].compactMap { Double($0) }; if v.count != 4 { fail("bad box") }
    x0 = max(0, min(W - 2, Int(v[0] * Double(W)))); y0 = max(0, min(H - 2, Int(v[1] * Double(H))))
    w = max(2, min(W - x0, Int(v[2] * Double(W)))); h = max(2, min(H - y0, Int(v[3] * Double(H))))
  }
  guard let part = img.cropping(to: CGRect(x: x0, y: y0, width: w, height: h)) else { fail("bad box") }
  let req = VNGenerateForegroundInstanceMaskRequest(), handler = VNImageRequestHandler(cgImage: part, options: [:])
  do { try handler.perform([req]) } catch { fail("vision: \(error)") }
  var parts: [[String: Any]] = []
  if let obs = req.results?.first {
    for inst in obs.allInstances {
      guard let buf = try? obs.generateScaledMaskForImage(forInstances: IndexSet(integer: inst), from: handler) else { continue }
      CVPixelBufferLockBaseAddress(buf, .readOnly); defer { CVPixelBufferUnlockBaseAddress(buf, .readOnly) }
      let bw = CVPixelBufferGetWidth(buf), bh = CVPixelBufferGetHeight(buf), row = CVPixelBufferGetBytesPerRow(buf) / 4
      let p = CVPixelBufferGetBaseAddress(buf)!.assumingMemoryBound(to: Float.self)
      var m = [UInt8](repeating: 0, count: w * h)
      for y in 0..<h { let sy = min(bh - 1, y * bh / h); for x in 0..<w { m[y * w + x] = UInt8(max(0, min(1, p[sy * row + min(bw - 1, x * bw / w)])) * 255) } }
      // things that do not touch each other are parts of their own
      var id = [Int32](repeating: 0, count: w * h), q = [Int](); var n: Int32 = 0
      for s in 0..<(w * h) where m[s] > 24 && id[s] == 0 {
        n += 1; id[s] = n; q.removeAll(keepingCapacity: true); q.append(s); var k = 0, bx0 = w, by0 = h, bx1 = 0, by1 = 0, solid = 0
        while k < q.count { let c = q[k]; k += 1; let cx = c % w, cy = c / w; if m[c] > 127 { solid += 1 }; bx0 = min(bx0, cx); bx1 = max(bx1, cx); by0 = min(by0, cy); by1 = max(by1, cy)
          if cx > 0, m[c - 1] > 24, id[c - 1] == 0 { id[c - 1] = n; q.append(c - 1) }; if cx < w - 1, m[c + 1] > 24, id[c + 1] == 0 { id[c + 1] = n; q.append(c + 1) }
          if cy > 0, m[c - w] > 24, id[c - w] == 0 { id[c - w] = n; q.append(c - w) }; if cy < h - 1, m[c + w] > 24, id[c + w] == 0 { id[c + w] = n; q.append(c + w) } }
        let share = Double(solid) / Double(W * H); if share < 0.0025 || parts.count >= 12 { continue }
        var out = [UInt8](repeating: 0, count: W * H); for c in q { out[(c / w + y0) * W + c % w + x0] = m[c] }
        let file = "m\(parts.count).png"; saveGrey(out, W, H, dir.appendingPathComponent(file).path)
        let r = { (v: Double) in (v * 100000).rounded() / 100000 }
        parts.append(["file": file, "box": [r(Double(bx0 + x0) / Double(W)), r(Double(by0 + y0) / Double(H)), r(Double(bx1 - bx0 + 1) / Double(W)), r(Double(by1 - by0 + 1) / Double(H))], "share": r(share)])
      }
    }
  }
  FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: ["width": W, "height": H, "parts": parts]))
}

// ---------------------------------------------------------------- fill
// Patches from the rest of the picture, coarse to fine (PatchMatch, then every covered pixel is the average of the patches over it).
struct Level { var w: Int, h: Int, c: [Float], hole: [Bool] }
struct Rng { var s: UInt64 = 88172645463325252; mutating func next(_ n: Int) -> Int { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return Int(s % UInt64(max(1, n))) } }
func half(_ l: Level) -> Level {
  let w = max(1, l.w / 2), h = max(1, l.h / 2); var c = [Float](repeating: 0, count: w * h * 3), hole = [Bool](repeating: false, count: w * h)
  for y in 0..<h { for x in 0..<w { var r: Float = 0, g: Float = 0, b: Float = 0, n: Float = 0
    for dy in 0..<2 { for dx in 0..<2 { let i = min(l.h - 1, y * 2 + dy) * l.w + min(l.w - 1, x * 2 + dx); if !l.hole[i] { r += l.c[i * 3]; g += l.c[i * 3 + 1]; b += l.c[i * 3 + 2]; n += 1 } } }
    let j = y * w + x; if n < 2 { hole[j] = true }; if n > 0 { c[j * 3] = r / n; c[j * 3 + 1] = g / n; c[j * 3 + 2] = b / n } } }
  return Level(w: w, h: h, c: c, hole: hole)
}
// a soft first guess: colours spread into the gap from its edge
func spread(_ l: inout Level) {
  var known = l.hole.map { !$0 }, todo = l.hole.indices.filter { l.hole[$0] }
  while !todo.isEmpty { var next = [Int](), set = [(Int, Float, Float, Float)]()
    for i in todo { let x = i % l.w, y = i / l.w; var r: Float = 0, g: Float = 0, b: Float = 0, n: Float = 0
      for (dx, dy) in [(-1, 0), (1, 0), (0, -1), (0, 1)] { let X = x + dx, Y = y + dy; if X < 0 || Y < 0 || X >= l.w || Y >= l.h { continue }; let j = Y * l.w + X; if known[j] { r += l.c[j * 3]; g += l.c[j * 3 + 1]; b += l.c[j * 3 + 2]; n += 1 } }
      if n > 0 { set.append((i, r / n, g / n, b / n)) } else { next.append(i) } }
    if set.isEmpty { break }; for (i, r, g, b) in set { l.c[i * 3] = r; l.c[i * 3 + 1] = g; l.c[i * 3 + 2] = b; known[i] = true }; todo = next }
}
func fill() {
  let img = load(a[2]), W = img.width, H = img.height, mi = load(a[3]); if mi.width != W || mi.height != H { fail("the mask has another size") }
  var px = rgba(img); let mk = rgba(mi)
  // the gap is a little larger than the thing, so none of its edge or its soft shadow line is copied from
  var hole = [Bool](repeating: false, count: W * H), grow = max(3, max(W, H) / 130); for i in 0..<(W * H) { hole[i] = mk[i * 4] > 20 }
  while grow > 0 { grow -= 1; let was = hole; for y in 0..<H { for x in 0..<W { let i = y * W + x; if !was[i], (x > 0 && was[i - 1]) || (x < W - 1 && was[i + 1]) || (y > 0 && was[i - W]) || (y < H - 1 && was[i + W]) { hole[i] = true } } } }
  let covered = hole.lazy.filter { $0 }.count; if covered == 0 { save(img, a[4]); print("ok 0"); return }; if covered > W * H * 9 / 10 { fail("too much of the picture would be painted over") }
  var full = Level(w: W, h: H, c: [Float](repeating: 0, count: W * H * 3), hole: hole); for i in 0..<(W * H) { for k in 0..<3 { full.c[i * 3 + k] = Float(px[i * 4 + k]) } }
  var pyr = [full]; while min(pyr.last!.w, pyr.last!.h) > 48 { pyr.append(half(pyr.last!)) }
  var shun = [Bool](repeating: false, count: W * H); if a.count == 6 { let v = load(a[5]); if v.width == W && v.height == H { let q = rgba(v); for i in 0..<(W * H) { shun[i] = q[i * 4] > 20 } } }
  let R = 3; var rng = Rng(), nx = [Int32](), ny = [Int32](), above: Level? = nil
  for li in stride(from: pyr.count - 1, through: 0, by: -1) {
    var l = pyr[li]; let w = l.w, h = l.h
    if let up = above { for y in 0..<h { for x in 0..<w { let i = y * w + x; if l.hole[i] { let j = min(up.h - 1, y / 2) * up.w + min(up.w - 1, x / 2); for k in 0..<3 { l.c[i * 3 + k] = up.c[j * 3 + k] } } } } } else { spread(&l) }
    // what may be copied from: places whose whole patch is picture
    var bad = [Bool](repeating: false, count: w * h), want = [Int]()
    var sum = [Int32](repeating: 0, count: (w + 1) * (h + 1)); for y in 0..<h { for x in 0..<w { sum[(y + 1) * (w + 1) + x + 1] = (l.hole[y * w + x] || shun[min(H - 1, (y << li) + (1 << li) / 2) * W + min(W - 1, (x << li) + (1 << li) / 2)] ? 1 : 0) + sum[y * (w + 1) + x + 1] + sum[(y + 1) * (w + 1) + x] - sum[y * (w + 1) + x] } }
    for y in 0..<h { for x in 0..<w { let xa = max(0, x - R), ya = max(0, y - R), xb = min(w, x + R + 1), yb = min(h, y + R + 1); let n = sum[yb * (w + 1) + xb] - sum[ya * (w + 1) + xb] - sum[yb * (w + 1) + xa] + sum[ya * (w + 1) + xa]; if n > 0 { for yy in ya..<yb where want.last != y * w + x { for xx in xa..<xb where l.hole[yy * w + xx] { want.append(y * w + x); break } } }; bad[y * w + x] = n > 0 || x < R || y < R || x >= w - R || y >= h - R } }
    let good = bad.indices.filter { !bad[$0] }; if good.isEmpty { above = l; nx = []; continue }
    var mx = [Int32](repeating: 0, count: w * h), my = mx; let pw = above?.w ?? 0, ph = above?.h ?? 0
    for i in want { let x = i % w, y = i / w; var sx = 0, sy = 0, ok = false; if !nx.isEmpty { let j = min(ph - 1, y / 2) * pw + min(pw - 1, x / 2); sx = Int(nx[j]) * 2 + x % 2; sy = Int(ny[j]) * 2 + y % 2; ok = sx >= 0 && sy >= 0 && sx < w && sy < h && !bad[sy * w + sx] }; if !ok { let g = good[rng.next(good.count)]; sx = g % w; sy = g / w }; mx[i] = Int32(sx); my[i] = Int32(sy) }
    let rounds = li == 0 ? 1 : li == 1 ? 2 : li == 2 ? 4 : 8, far = Float(40) / Float(h * h)
    var cost = [Float](repeating: 0, count: w * h), isWant = [Bool](repeating: false, count: w * h); for i in want { isWant[i] = true }
    for _ in 0..<rounds {
      l.c.withUnsafeBufferPointer { c in
        // how unlike two patches are; a place much higher or lower in the picture costs a little more (sky stays sky)
        func dist(_ x: Int, _ y: Int, _ sx: Int, _ sy: Int, _ best: Float) -> Float {
          var d = Float((sy - y) * (sy - y)) * far * 49 * 3
          for dy in -R...R { let Y = y + dy; if Y < 0 || Y >= h { continue }; for dx in -R...R { let X = x + dx; if X < 0 || X >= w { continue }; let p = (Y * w + X) * 3, q = ((sy + dy) * w + sx + dx) * 3; let r = c[p] - c[q], g = c[p + 1] - c[q + 1], b = c[p + 2] - c[q + 2]; d += r * r + g * g + b * b }; if d >= best { return d } }
          return d
        }
        for i in want { cost[i] = dist(i % w, i / w, Int(mx[i]), Int(my[i]), .infinity) }
        for pass in 0..<(li == 0 ? 2 : 4) { let fwd = pass % 2 == 0, s = fwd ? -1 : 1
          for k in 0..<want.count { let i = want[fwd ? k : want.count - 1 - k], x = i % w, y = i / w; var bx = Int(mx[i]), by = Int(my[i]), bd = cost[i]
            func attempt(_ sx: Int, _ sy: Int) { if sx < 0 || sy < 0 || sx >= w || sy >= h || bad[sy * w + sx] || (sx == bx && sy == by) { return }; let d = dist(x, y, sx, sy, bd); if d < bd { bd = d; bx = sx; by = sy } }
            if x + s >= 0, x + s < w, isWant[i + s] { attempt(Int(mx[i + s]) - s, Int(my[i + s])) }
            if y + s >= 0, y + s < h, isWant[i + s * w] { attempt(Int(mx[i + s * w]), Int(my[i + s * w]) - s) }
            var r = li == 0 ? 8 : max(w, h); while r >= 1 { attempt(bx + rng.next(2 * r + 1) - r, by + rng.next(2 * r + 1) - r); r /= 2 }
            mx[i] = Int32(bx); my[i] = Int32(by); cost[i] = bd } }
      }
      var acc = [Float](repeating: 0, count: w * h * 3), wt = [Float](repeating: 0, count: w * h); let sorted = want.map { cost[$0] }.sorted(), sig = max(30, sorted[sorted.count * 3 / 4])
      for i in want { let x = i % w, y = i / w, sx = Int(mx[i]), sy = Int(my[i]), g = exp(-cost[i] / (2 * sig)) + 1e-4
        for dy in -R...R { let Y = y + dy; if Y < 0 || Y >= h { continue }; for dx in -R...R { let X = x + dx; if X < 0 || X >= w { continue }; let p = Y * w + X; if !l.hole[p] { continue }; let q = ((sy + dy) * w + sx + dx) * 3, f = g / Float(1 + dx * dx + dy * dy); acc[p * 3] += l.c[q] * f; acc[p * 3 + 1] += l.c[q + 1] * f; acc[p * 3 + 2] += l.c[q + 2] * f; wt[p] += f } } }
      for i in 0..<(w * h) where l.hole[i] && wt[i] > 0 { for k in 0..<3 { l.c[i * 3 + k] = acc[i * 3 + k] / wt[i] } }
    }
    nx = mx; ny = my; above = l
  }
  // a soft seam, three pixels wide
  let done = above!; var soft = [Float](repeating: 0, count: W * H); for i in 0..<(W * H) { soft[i] = hole[i] ? 1 : 0 }
  for _ in 0..<2 { let was = soft; for y in 1..<(H - 1) { for x in 1..<(W - 1) { let i = y * W + x; if hole[i] { soft[i] = (was[i] * 2 + was[i - 1] + was[i + 1] + was[i - W] + was[i + W]) / 6 } } } }
  for i in 0..<(W * H) where hole[i] { for k in 0..<3 { px[i * 4 + k] = UInt8(max(0, min(255, (full.c[i * 3 + k] * (1 - soft[i]) + done.c[i * 3 + k] * soft[i]).rounded()))) }; px[i * 4 + 3] = 255 }
  let out = px.withUnsafeMutableBytes { b in CGContext(data: b.baseAddress, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!.makeImage()! }
  save(out, a[4]); print("ok \(covered)")
}

if a.count >= 4 && (a.count == 4 || a.count == 8) && a[1] == "find" { find() } else if (a.count == 5 || a.count == 6) && a[1] == "fill" { fill() } else { fail("usage: separate find image folder [x y w h] | separate fill image mask.png out.png [avoid.png]") }
