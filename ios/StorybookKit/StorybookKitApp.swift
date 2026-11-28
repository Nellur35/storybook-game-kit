import SwiftUI
import UIKit

@main
struct StorybookKitApp: App {
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            StorybookPlayer()
                .background(Color(red: 0.965, green: 0.937, blue: 0.882))
                .onAppear { keepScreenAwake(scenePhase == .active) }
                .onChange(of: scenePhase) { phase in
                    keepScreenAwake(phase == .active)
                }
        }
    }

    private func keepScreenAwake(_ enabled: Bool) {
        UIApplication.shared.isIdleTimerDisabled = enabled
    }
}
