// 사파리 엔진(WKWebView)으로 화면을 열어 찍는다. 맥에서만 돈다.
//
//   swift scripts/webkit.swift <주소> <폭> <높이> <저장할 png>
//
// 아이폰의 브라우저는 전부 사파리 엔진이라 크롬으로는 못 보는 어긋남이 있다.
// 창을 화면 밖에 숨겨 두므로 전환(transition)이 멈춰 있다. 찍기 전에 끝난 모습으로 돌린다.
import AppKit
import WebKit

let a = CommandLine.arguments, w = Double(a[2])!, h = Double(a[3])!
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let cfg = WKWebViewConfiguration()
cfg.websiteDataStore = .nonPersistent()
cfg.mediaTypesRequiringUserActionForPlayback = .all
let v = WKWebView(frame: NSRect(x: 0, y: 0, width: w, height: h), configuration: cfg)
let win = NSWindow(contentRect: v.frame, styleMask: [.borderless], backing: .buffered, defer: false)
win.setFrameOrigin(NSPoint(x: -5000, y: -5000))
win.contentView = v
win.orderBack(nil)
v.load(URLRequest(url: URL(string: a[1])!))

let settle = """
await new Promise(r => setTimeout(r, 2500));
const css = document.createElement('style');
css.textContent = '*{transition:none!important} span[aria-hidden]>span{opacity:1!important}';
document.head.append(css);
await Promise.all([...document.images].filter(i => i.getBoundingClientRect().top < innerHeight).map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 4000); })));
await new Promise(r => setTimeout(r, 600));
const t = document.querySelector('.title-art')?.getBoundingClientRect();
return JSON.stringify({ wide: document.documentElement.scrollWidth - document.documentElement.clientWidth, title: t && [t.left, t.top, t.width, t.height].map(x => +x.toFixed(1)) });
"""
DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
  v.callAsyncJavaScript(settle, arguments: [:], in: nil, in: .page) { r in
    switch r { case .success(let x): print(x); case .failure(let e): print("실패", e.localizedDescription) }
    v.takeSnapshot(with: nil) { img, _ in
      if let t = img?.tiffRepresentation, let b = NSBitmapImageRep(data: t) {
        try? b.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[4]))
      }
      exit(0)
    }
  }
}
app.run()
