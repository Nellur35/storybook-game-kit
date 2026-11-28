import XCTest

final class StorybookKitUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testOpensEmbeddedStoryAndGuardsExit() {
        XCUIDevice.shared.orientation = .landscapeLeft
        let app = XCUIApplication()
        app.launch()

        let web = app.webViews.firstMatch
        XCTAssertTrue(web.waitForExistence(timeout: 15))
        XCTAssertFalse(app.staticTexts["storybook-load-error"].exists)
        XCTAssertFalse(web.buttons["כלים ליוצרי הסיפורים"].exists)

        let cover = web.buttons.matching(NSPredicate(format: "label CONTAINS %@", "הרובוט והפעמון הקטן")).firstMatch
        XCTAssertTrue(cover.waitForExistence(timeout: 15))
        cover.tap()

        let exit = web.buttons["למדף הספרים, לחיצה ארוכה"]
        XCTAssertTrue(exit.waitForExistence(timeout: 8))
        exit.tap()
        XCTAssertTrue(exit.exists)
        exit.press(forDuration: 1.4)
        XCTAssertTrue(cover.waitForExistence(timeout: 8))
    }
}
