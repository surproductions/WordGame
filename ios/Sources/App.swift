import UIKit
import WebKit

/// Serves the bundled game at app://game/, because pages opened from file:// can't fetch their data.
final class GameFiles: NSObject, WKURLSchemeHandler {
    private let root = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL
    private let types = ["html": "text/html", "css": "text/css", "js": "text/javascript", "json": "application/json", "txt": "text/plain", "woff2": "font/woff2"]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        let url = task.request.url!
        let file = root.appendingPathComponent(url.path.isEmpty || url.path == "/" ? "index.html" : url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let type = types[file.pathExtension] ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": type + "; charset=utf-8", "Content-Length": String(data.count),
        ])!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class GameController: UIViewController, WKNavigationDelegate {
    /// iOS may drop the page to free memory while the app is in the background; without this it comes back blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    override func viewDidLoad() {
        super.viewDidLoad()
        // The page's sky colour, showing behind the status bar.
        let sky = UIColor { $0.userInterfaceStyle == .dark
            ? UIColor(red: 0x16 / 255, green: 0x21 / 255, blue: 0x3f / 255, alpha: 1)
            : UIColor(red: 0xbf / 255, green: 0xe6 / 255, blue: 0xf5 / 255, alpha: 1) }
        view.backgroundColor = sky

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(GameFiles(), forURLScheme: "app")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = sky
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
        ])
        // `-start daily` opens a mode directly; the build check uses it.
        let start = UserDefaults.standard.string(forKey: "start") ?? "home"
        // `-host localhost` marks a test run, which never counts as a player.
        let host = UserDefaults.standard.string(forKey: "host") ?? "game"
        web.load(URLRequest(url: URL(string: "app://\(host)/index.html#\(start)")!))
    }
}

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = GameController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}
