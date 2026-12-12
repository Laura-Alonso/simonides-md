// Draws the background of the macOS installer window (.dmg).
// Run from src-tauri/:  swift dmg/background.swift
// It writes dmg/background.tiff with a 1x and a 2x (Retina) image.
// The layout matches bundle.macOS.dmg in tauri.conf.json: a 660×400 window,
// the app icon centred at (180, 170) and the Applications link at (480, 170).
// Finder always shows a window with a background picture in light mode
// (black file names), so the background must stay light.
import AppKit

let width: CGFloat = 660, height: CGFloat = 400

func color(_ hex: UInt32, _ alpha: CGFloat = 1) -> NSColor {
    NSColor(srgbRed: CGFloat((hex >> 16) & 0xff) / 255,
            green: CGFloat((hex >> 8) & 0xff) / 255,
            blue: CGFloat(hex & 0xff) / 255, alpha: alpha)
}

func render(scale: CGFloat) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil,
        pixelsWide: Int(width * scale), pixelsHigh: Int(height * scale),
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: width, height: height)  // points: 72 dpi at 1x, 144 dpi at 2x
    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.current = ctx
    // The context already maps points to pixels (rep.size); flip it so that
    // y grows downwards, like Finder's icon positions.
    let cg = ctx.cgContext
    cg.translateBy(x: 0, y: height)
    cg.scaleBy(x: 1, y: -1)

    // Soft grey-blue gradient (the app's light theme).
    NSGradient(starting: color(0xf7f9fa), ending: color(0xe6ecef))!
        .draw(in: NSRect(x: 0, y: 0, width: width, height: height), angle: 90)

    // Arrow from the app to the Applications folder.
    let y: CGFloat = 170
    let petrol = color(0x476779)
    let shaft = NSBezierPath()
    shaft.move(to: NSPoint(x: 272, y: y))
    shaft.line(to: NSPoint(x: 384, y: y))
    shaft.lineWidth = 3.5
    shaft.lineCapStyle = .round
    petrol.withAlphaComponent(0.85).setStroke()
    shaft.stroke()
    let head = NSBezierPath()
    head.move(to: NSPoint(x: 372, y: y - 12))
    head.line(to: NSPoint(x: 388, y: y))
    head.line(to: NSPoint(x: 372, y: y + 12))
    head.lineWidth = 3.5
    head.lineCapStyle = .round
    head.lineJoinStyle = .round
    head.stroke()

    // Caption under the icons and their names.
    let caption = "Drag simonides-md to Applications to install" as NSString
    let attrs: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: 13, weight: .regular),
        .foregroundColor: color(0x5b6873),
    ]
    let size = caption.size(withAttributes: attrs)
    // NSString drawing needs an unflipped context: undo the flip for the text.
    cg.saveGState()
    cg.translateBy(x: 0, y: height)
    cg.scaleBy(x: 1, y: -1)
    caption.draw(at: NSPoint(x: (width - size.width) / 2, y: height - 300 - size.height),
                 withAttributes: attrs)
    cg.restoreGState()

    NSGraphicsContext.restoreGraphicsState()
    return rep
}

let image = NSImage(size: NSSize(width: width, height: height))
image.addRepresentation(render(scale: 1))
image.addRepresentation(render(scale: 2))
let tiff = image.tiffRepresentation(using: .lzw, factor: 1)!
try! tiff.write(to: URL(fileURLWithPath: "dmg/background.tiff"))
print("dmg/background.tiff")
