import SwiftUI
import WebKit

struct StorybookPlayer: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> StorybookViewController {
        StorybookViewController()
    }

    func updateUIViewController(_ controller: StorybookViewController, context: Context) {}
}

final class StorybookViewController: UIViewController, WKNavigationDelegate {
    private let bookURL = Bundle.main.url(forResource: "storybook-kit", withExtension: "html")
    private var webView: WKWebView?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.965, green: 0.937, blue: 0.882, alpha: 1)
        guard let bookURL else {
            showProblem()
            return
        }

        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        let nativePlayer = WKUserScript(
            source: "window.StorybookNativePlayer = true;",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        configuration.userContentController.addUserScript(nativePlayer)

        let book = WKWebView(frame: .zero, configuration: configuration)
        book.navigationDelegate = self
        book.accessibilityIdentifier = "storybook-web-view"
        book.isOpaque = false
        book.backgroundColor = .clear
        book.scrollView.backgroundColor = .clear
        book.scrollView.contentInsetAdjustmentBehavior = .never
        book.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(book)
        NSLayoutConstraint.activate([
            book.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            book.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            book.topAnchor.constraint(equalTo: view.topAnchor),
            book.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        webView = book
        book.loadFileURL(bookURL, allowingReadAccessTo: bookURL)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let url = navigationAction.request.url
        let allowed = navigationAction.targetFrame?.isMainFrame == true
            && url?.standardizedFileURL == bookURL?.standardizedFileURL
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if (error as NSError).code != NSURLErrorCancelled { showProblem() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showProblem()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if let bookURL {
            webView.loadFileURL(bookURL, allowingReadAccessTo: bookURL)
        }
    }

    private func showProblem() {
        webView?.removeFromSuperview()
        webView = nil
        let message = UILabel()
        message.text = "קובץ המשחק לא נטען. נסו לבנות מחדש את האפליקציה."
        message.accessibilityIdentifier = "storybook-load-error"
        message.textAlignment = .center
        message.numberOfLines = 0
        message.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(message)
        NSLayoutConstraint.activate([
            message.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            message.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24),
            message.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24)
        ])
    }
}
