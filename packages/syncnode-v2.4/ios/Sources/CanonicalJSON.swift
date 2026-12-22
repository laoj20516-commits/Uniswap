import Foundation
import CoreFoundation

func canonicalJSON(_ value: Any) throws -> Data {
    func encode(_ item: Any) throws -> String {
        if item is NSNull { return "null" }
        if let dictionary = item as? [String: Any] {
            let keys = dictionary.keys.sorted { $0.utf16.lexicographicallyPrecedes($1.utf16) }
            return "{" + (try keys.map { try encode($0) + ":" + encode(dictionary[$0]!) }).joined(separator: ",") + "}"
        }
        if let array = item as? [Any] { return "[" + (try array.map(encode)).joined(separator: ",") + "]" }
        if let number = item as? NSNumber {
            if CFGetTypeID(number) == CFBooleanGetTypeID() { return number.boolValue ? "true" : "false" }
            guard number.doubleValue.isFinite, number.doubleValue.rounded() == number.doubleValue,
                  abs(number.doubleValue) <= 9007199254740991 else { throw DeviceError.rejected("Noncanonical number") }
            return String(number.int64Value)
        }
        if let string = item as? String {
            let data = try JSONSerialization.data(withJSONObject: string, options: [.fragmentsAllowed, .withoutEscapingSlashes])
            return String(decoding: data, as: UTF8.self)
        }
        throw DeviceError.rejected("Noncanonical JSON")
    }
    return Data(try encode(value).utf8)
}
