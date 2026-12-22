import Foundation
import XCTest

final class SandboxAuthorizationTests: XCTestCase {
    func testAuthorizedSharingAndEntitlementDenial() throws {
        continueAfterFailure = false
        let prefix = try XCTUnwrap(
            Bundle(for: Self.self).object(forInfoDictionaryKey: "LabBundlePrefix") as? String
        )
        let writer = XCUIApplication(bundleIdentifier: prefix + ".writer")
        let reader = XCUIApplication(bundleIdentifier: prefix + ".reader")
        let outside = XCUIApplication(bundleIdentifier: prefix + ".outside")
        defer {
            writer.terminate()
            reader.terminate()
            outside.terminate()
        }

        writer.launch()
        tap("clear-fixture", in: writer)
        expect(["CLEAR_OK"], in: writer)
        tap("write-fixture", in: writer)
        expect(["WRITE_OK"], in: writer)
        let marker = writer.staticTexts["fixture-marker"].label
        XCTAssertNotNil(UUID(uuidString: marker))

        reader.launch()
        tap("read-fixture", in: reader)
        expect(["READ_OK"], in: reader)
        XCTAssertEqual(reader.staticTexts["fixture-marker"].label, marker)

        outside.launch()
        tap("check-denial", in: outside)
        expect(["DENIED_MISSING_ENTITLEMENT", "DENIED_NOT_VISIBLE"], in: outside)
        XCTAssertFalse(outside.staticTexts["fixture-marker"].exists)
        if outside.staticTexts["keychain-status"].exists {
            let receipt = XCTAttachment(string: outside.staticTexts["keychain-status"].label)
            receipt.name = "Outside App synthetic Keychain query status"
            receipt.lifetime = .keepAlways
            add(receipt)
        }

        // Confirm the outsider did not simply observe an empty or deleted fixture.
        reader.terminate()
        reader.launch()
        tap("read-fixture", in: reader)
        expect(["READ_OK"], in: reader)
        XCTAssertEqual(reader.staticTexts["fixture-marker"].label, marker)

        writer.activate()
        tap("clear-fixture", in: writer)
        expect(["CLEAR_OK"], in: writer)
        reader.terminate()
        reader.launch()
        tap("read-fixture", in: reader)
        expect(["EMPTY_OK"], in: reader)
    }

    private func tap(_ id: String, in app: XCUIApplication,
                     file: StaticString = #filePath, line: UInt = #line) {
        let button = app.buttons[id]
        XCTAssertTrue(button.waitForExistence(timeout: 10), file: file, line: line)
        button.tap()
    }

    private func expect(_ codes: [String], in app: XCUIApplication,
                        file: StaticString = #filePath, line: UInt = #line) {
        let status = app.staticTexts["lab-status"]
        let predicate = NSPredicate { object, _ in
            guard let element = object as? XCUIElement, element.exists else { return false }
            return codes.contains(element.label)
        }
        let match = XCTNSPredicateExpectation(predicate: predicate, object: status)
        let outcome = XCTWaiter.wait(for: [match], timeout: 10)
        XCTAssertEqual(outcome, .completed, "Expected \(codes), got \(status.label)", file: file, line: line)
    }
}

