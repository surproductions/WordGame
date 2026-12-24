import XCTest

/// Plays the real app in a simulator with the on-screen keyboard. `-host localhost`
/// makes the game treat itself as a test, so nothing is sent to the player counts.
final class PlayTests: XCTestCase {
    var app: XCUIApplication!

    override func setUp() { continueAfterFailure = false }

    func open(_ start: String) {
        app = XCUIApplication()
        app.launchArguments = ["-host", "localhost", "-start", start]
        app.launch()
    }
    func tap(_ label: String, line: UInt = #line) {
        let b = app.webViews.buttons[label].firstMatch
        XCTAssertTrue(b.waitForExistence(timeout: 20), "no button “\(label)”", line: line)
        b.tap()
    }
    func see(_ text: String, line: UInt = #line) {
        let t = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", text)).firstMatch
        XCTAssertTrue(t.waitForExistence(timeout: 20), "“\(text)” isn’t on screen", line: line)
    }
    func type(_ text: String) {
        let box = app.webViews.textFields.firstMatch
        XCTAssertTrue(box.waitForExistence(timeout: 20))
        box.tap()
        box.typeText(text)
    }
    func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/simulator-\(name).png"))
    }

    func testRarest() {
        open("rarest")
        tap("Start")
        type("zzqqzzqq\n")
        see("on the list")
        shot("refused")
        tap("Skip this one")
        see("Answers by rarity")
        shot("results")
        for _ in 0..<5 { app.swipeUp() }
        sleep(1)
        shot("results-lower")
        let quit = app.webViews.buttons["Quit"].firstMatch.frame
        XCTAssertTrue(quit.minY > 0 && quit.maxY < 150, "Quit scrolled away: \(quit)")
        tap("Quit")
        see("Quit this game?")
        shot("quit")
        tap("Keep playing")
        tap("Quit")
        app.webViews.buttons.matching(NSPredicate(format: "label == 'Quit'")).allElementsBoundByIndex.last!.tap()
        see("Say what the rest of the flock")
        shot("home")
    }

    func testPassThePhone() {
        open("party")
        see("playing?")
        shot("party")
        tap("Start")
        tap("I’m Player 1")
        tap("Skip")
        tap("I’m Player 2")
        tap("Skip")
        see("The answers")
        shot("party-round")
        tap("Next round")
        see("Round 2 of 5")
    }

    func testComesBackAfterLeavingTheApp() {
        open("chain")
        tap("Start")
        see("Next word starts with")
        shot("chain")
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.webViews.buttons["Quit"].waitForExistence(timeout: 20) || app.webViews.buttons["Home"].exists)
        tap("Settings")
        see("Time for each prompt")
        sleep(1)
        shot("settings")
        XCTAssertFalse(app.buttons["No limit"].exists, "the time menu opened by itself")
        tap("Close")
    }
}
