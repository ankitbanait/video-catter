// Round 4 (I-4): draws the DMG window background (app on the left, arrow, Applications on the right).
// Run: swift tools/dmg_background.swift build   ->  build/dmg-background{,-signed}{,@2x}.png
// The plain variant carries a "first time" note for unsigned builds; the -signed variant leaves it out.
import AppKit

let W: CGFloat = 660, H: CGFloat = 420
let out = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "build"

func draw(scale: CGFloat, note: Bool) -> Data {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W * scale), pixelsHigh: Int(H * scale),
                               bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                               colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: W, height: H)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    // Top-left origin, to match Finder's icon positions.
    let ctx = NSGraphicsContext.current!.cgContext
    ctx.translateBy(x: 0, y: H); ctx.scaleBy(x: 1, y: -1)
    NSColor(calibratedRed: 0.965, green: 0.961, blue: 0.949, alpha: 1).setFill()
    NSRect(x: 0, y: 0, width: W, height: H).fill()

    func text(_ s: String, _ y: CGFloat, size: CGFloat, weight: NSFont.Weight, color: NSColor, x: CGFloat = 0, width: CGFloat = W, align: NSTextAlignment = .center) {
        let p = NSMutableParagraphStyle(); p.alignment = align; p.lineSpacing = 2
        let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color, .paragraphStyle: p]
        NSGraphicsContext.saveGraphicsState()
        ctx.translateBy(x: 0, y: H); ctx.scaleBy(x: 1, y: -1)   // text draws upright
        NSAttributedString(string: s, attributes: attrs).draw(in: NSRect(x: x, y: H - y - size * 3, width: width, height: size * 3))
        NSGraphicsContext.restoreGraphicsState()
    }
    let ink = NSColor(calibratedWhite: 0.13, alpha: 1), sub = NSColor(calibratedWhite: 0.40, alpha: 1)
    text("Drag Video Catter into Applications", 46, size: 19, weight: .semibold, color: ink)

    // Arrow between the two icons (icons sit at x 170 and 490, y 190).
    let arrow = NSBezierPath()
    arrow.move(to: NSPoint(x: 262, y: 190)); arrow.line(to: NSPoint(x: 392, y: 190))
    arrow.move(to: NSPoint(x: 378, y: 178)); arrow.line(to: NSPoint(x: 394, y: 190)); arrow.line(to: NSPoint(x: 378, y: 202))
    arrow.lineWidth = 3; arrow.lineCapStyle = .round; arrow.lineJoinStyle = .round
    NSColor(calibratedRed: 0.17, green: 0.45, blue: 0.86, alpha: 1).setStroke(); arrow.stroke()

    if note {
        let box = NSRect(x: 40, y: 300, width: W - 80, height: 86)
        NSColor.white.setFill(); NSBezierPath(roundedRect: box, xRadius: 10, yRadius: 10).fill()
        NSColor(calibratedWhite: 0.85, alpha: 1).setStroke(); let b = NSBezierPath(roundedRect: box, xRadius: 10, yRadius: 10); b.lineWidth = 1; b.stroke()
        text("Opening it the first time", 312, size: 13, weight: .semibold, color: ink, x: 60, width: W - 120, align: .left)
        text("If macOS says Video Catter can't be opened, click Done, then open System Settings > Privacy & Security, scroll down and click Open Anyway. You only do this once.", 334, size: 12, weight: .regular, color: sub, x: 60, width: W - 120, align: .left)
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])!
}

for (note, suffix) in [(true, ""), (false, "-signed")] {
    for (scale, tag) in [(CGFloat(1), ""), (CGFloat(2), "@2x")] {
        let url = URL(fileURLWithPath: out).appendingPathComponent("dmg-background\(suffix)\(tag).png")
        try! draw(scale: scale, note: note).write(to: url)
        print(url.path)
    }
}
