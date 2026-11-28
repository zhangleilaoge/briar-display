import AppKit
import Foundation

func fail(_ message: String) -> Never {
	FileHandle.standardError.write(Data("Word 转 PDF 失败：\(message)\n".utf8))
	exit(1)
}

guard CommandLine.arguments.count == 3 else {
	fail("用法：word-to-pdf <输入 doc/docx> <输出 pdf>")
}

let inputURL = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2]).standardizedFileURL
guard FileManager.default.fileExists(atPath: inputURL.path) else {
	fail("文件不存在：\(inputURL.path)")
}

let document: NSAttributedString
do {
	document = try NSAttributedString(url: inputURL, options: [:], documentAttributes: nil)
} catch {
	fail("无法读取 \(inputURL.lastPathComponent)：\(error.localizedDescription)")
}

_ = NSApplication.shared
NSApp.setActivationPolicy(.prohibited)

guard let printInfo = NSPrintInfo().copy() as? NSPrintInfo else {
	fail("无法创建打印配置")
}
printInfo.paperSize = NSSize(width: 595.28, height: 841.89)
printInfo.topMargin = 56.7
printInfo.bottomMargin = 56.7
printInfo.leftMargin = 56.7
printInfo.rightMargin = 56.7
printInfo.horizontalPagination = .fit
printInfo.verticalPagination = .automatic
printInfo.isHorizontallyCentered = false
printInfo.isVerticallyCentered = false
printInfo.jobDisposition = .save
printInfo.dictionary()[NSPrintInfo.AttributeKey.jobSavingURL] = outputURL

let pageBounds = printInfo.imageablePageBounds
let textView = NSTextView(frame: NSRect(origin: .zero, size: pageBounds.size))
textView.textStorage?.setAttributedString(document)
textView.textContainerInset = .zero
textView.textContainer?.widthTracksTextView = true
textView.textContainer?.containerSize = NSSize(
	width: pageBounds.width,
	height: CGFloat.greatestFiniteMagnitude
)
textView.isHorizontallyResizable = false
textView.isVerticallyResizable = true

let operation = NSPrintOperation(view: textView, printInfo: printInfo)
operation.showsPrintPanel = false
operation.showsProgressPanel = false
guard operation.run() else {
	fail("系统打印服务未能生成 PDF")
}
guard let data = try? Data(contentsOf: outputURL), data.starts(with: Data("%PDF".utf8)) else {
	fail("输出文件不是有效 PDF：\(outputURL.path)")
}
