import XCTest

/// Plays the real app in a simulator with the on-screen keyboard. `-host localhost`
/// makes the game treat itself as a test, so nothing is sent to the player counts.
final class PlayTests: XCTestCase {
    var app: XCUIApplication!
    let device = ProcessInfo.processInfo.environment["DEVICE"] ?? "phone"
    var iPad: Bool { device == "ipad" }

    /// A simulator that has only just started can take over a minute to open its first app, draws its web page late
    /// and drops taps. So open the game once and wait until it answers; the tests then judge the game, not the start-up.
    override class func setUp() {
        super.setUp()
        let app = XCUIApplication(), began = Date()
        app.launchArguments = ["-host", "localhost", "-start", "chain"]
        app.launch()
        let start = app.webViews.buttons["Start"].firstMatch
        let drawn = start.waitForExistence(timeout: 180)
        print("WARM-UP first page drawn: \(drawn), after \(Int(-began.timeIntervalSinceNow)) s")
        for attempt in 1...4 where start.exists {
            start.tap()
            let answered = app.webViews.textFields.firstMatch.waitForExistence(timeout: 20)
            print("WARM-UP tap \(attempt) answered: \(answered)")
            if answered { break }
        }
        app.terminate()
    }
    override func setUp() { continueAfterFailure = false }
    override func tearDown() {
        if (testRun?.failureCount ?? 0) > 0 { shot("failed-" + name.filter { $0.isLetter }) }
        XCUIDevice.shared.orientation = .portrait
    }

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
    func follow(_ label: String, line: UInt = #line) {
        let a = app.webViews.links[label].firstMatch
        XCTAssertTrue(a.waitForExistence(timeout: 20), "no link “\(label)”", line: line)
        a.tap()
    }
    func see(_ text: String, line: UInt = #line) {
        let t = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] %@", text)).firstMatch
        XCTAssertTrue(t.waitForExistence(timeout: 20), "“\(text)” isn’t on screen", line: line)
    }
    /// The keyboard should open by itself. A new simulator shows a tip about sliding over the keys first.
    func keyboard(line: UInt = #line) {
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 15), "the keyboard didn’t open by itself", line: line)
        let tip = app.buttons["Continue"].firstMatch
        if tip.waitForExistence(timeout: 2) { tip.tap() }
    }
    func type(_ text: String, line: UInt = #line) {
        keyboard(line: line)
        app.webViews.textFields.firstMatch.typeText(text)
    }
    func shot(_ name: String) {
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/\(device)-\(name).png"))
    }

    func testRarest() {
        open("rarest")
        tap("Start")
        type("zzqqzzqq\n")
        see("on the list")
        sleep(1)
        shot("refused")
        // The prompt, the box and the button share one centre line, and the box and button one size.
        let box = app.webViews.textFields.firstMatch.frame, button = app.webViews.buttons["Answer"].firstMatch.frame
        XCTAssertEqual(box.midX, app.webViews.firstMatch.frame.midX, accuracy: 1)
        XCTAssertEqual(box.midX, button.midX, accuracy: 1)
        XCTAssertEqual(box.width, button.width, accuracy: 1)
        XCTAssertEqual(box.height, button.height, accuracy: 1)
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

    /// Closing the app halfway through today's seven keeps the place, and the result can be copied.
    func testTodaySurvivesClosingTheApp() {
        open("home")
        follow("Play today")
        type("zzqqzzqq\n")
        see("on the list")
        tap("Skip this one")
        tap("Next prompt")
        see("2 of 7")
        keyboard()
        shot("today")
        app.terminate()
        app.launch()
        follow("Finish today")                          // so the first answer was remembered
        for n in 2...7 {
            see("\(n) of 7")
            tap("Skip this one")
            tap(n < 7 ? "Next prompt" : "See your score")
        }
        tap("Copy result")
        XCTAssertTrue(app.webViews.buttons["Copied"].waitForExistence(timeout: 10), "the result wasn’t copied")
        shot("today-score")
    }

    func testTopTen() {
        open("roundup")
        tap("Start")
        type("zzqqzzqq\n")
        see("on the list")
        sleep(1)
        shot("top-ten")
        let stop = app.webViews.buttons["Give up"].firstMatch
        // Under the keyboard at first, and a tap there would type a letter.
        for _ in 0..<4 where stop.frame.maxY > app.keyboards.firstMatch.frame.minY - 55 {
            // Drag the board itself; a plain swipe can start on the keyboard.
            let corner = app.coordinate(withNormalizedOffset: .zero), x = app.frame.midX
            corner.withOffset(CGVector(dx: x, dy: app.keyboards.firstMatch.frame.minY - 80))
                .press(forDuration: 0.05, thenDragTo: corner.withOffset(CGVector(dx: x, dy: 150)))
        }
        sleep(1)
        XCTAssertLessThan(stop.frame.maxY, app.keyboards.firstMatch.frame.minY - 45, "can’t scroll to Give up: \(app.webViews.firstMatch.debugDescription)")
        shot("top-ten-scrolled")
        stop.tap()
        see("of 10")                                   // one tap is enough, although the keyboard closes
        shot("top-ten-end")
    }

    func testWhichIsRarer() {
        open("rarer")
        tap("Start")
        see("Which would fewer people say?")
        shot("pair")
        let menu = ["Quit", "Home", "How to play", "Stats", "Settings"]
        let words = app.webViews.buttons.matching(NSPredicate(format: "NOT (label IN %@)", menu)).allElementsBoundByIndex
        XCTAssertEqual(words.count, 2, "\(words.map(\.label))")
        words[1].tap()
        XCTAssertTrue(app.webViews.buttons["Next pair"].firstMatch.waitForExistence(timeout: 20), app.webViews.firstMatch.debugDescription)
        sleep(1)
        shot("pair-answered")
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
        keyboard()
        shot("chain")
        XCUIDevice.shared.press(.home)
        app.activate()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 20))
        sleep(3)                                       // a tap while the app is still coming back is lost
        XCTAssertTrue(app.webViews.buttons["Quit"].waitForExistence(timeout: 20) || app.webViews.buttons["Home"].exists)
        openSettings()
        sleep(1)
        shot("settings")
        XCTAssertFalse(app.buttons["No limit"].exists, "the time menu opened by itself")
        tap("Close")
    }

    /// One tap is enough for the buttons at the top, although the keyboard is open.
    func testTopButtonsWhileTyping() {
        open("roundup")
        tap("Start")
        type("abc")
        openSettings()
        tap("Close")
        XCTAssertEqual(app.webViews.textFields.firstMatch.value as? String, "abc")
        app.webViews.textFields.firstMatch.tap()
        keyboard()
        tap("Quit")
        see("Say what the rest of the flock")
    }

    func openSettings(line: UInt = #line) {
        tap("Settings", line: line)
        let title = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Time for each prompt'")).firstMatch
        if title.waitForExistence(timeout: 6) { return }
        shot("settings-ignored")
        tap("Settings", line: line)
        XCTFail("Settings ignored the first tap; the second " + (title.waitForExistence(timeout: 6) ? "worked" : "was ignored too"), line: line)
    }

    func testTurningAnIPad() throws {
        try XCTSkipUnless(iPad, "phones stay upright")
        open("bullseye")
        tap("Start")
        keyboard()
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(2)
        type("zzqqzzqq\n")
        see("on the list")
        sleep(1)
        shot("sideways")
        // The bar with cut and paste on it sits on top of the keys and isn't part of the keyboard's frame.
        let keys = app.keyboards.firstMatch.frame.minY - 55
        let box = app.webViews.textFields.firstMatch.frame
        let message = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'on the list'")).firstMatch.frame
        XCTAssertLessThan(box.maxY, keys, "the box is behind the keyboard")
        XCTAssertLessThan(message.maxY, keys, "the message is behind the keyboard")
        tap("Skip this one")
        see("Answers by rarity")
        shot("sideways-results")
    }
}
