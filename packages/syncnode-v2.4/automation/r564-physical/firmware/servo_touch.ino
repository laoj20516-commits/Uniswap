// Arduino-compatible 2-axis servo rig + vertical tap servo.
// Wiring: X servo D9, Y servo D10, tap servo D11; use external 5V supply
// with common ground. Calibrate mechanical range before placing phone below.
#include <Servo.h>
Servo sx, sy, press;
const int UP = 55;
const int DOWN = 85;
void setup() {
  Serial.begin(115200);
  // Serial reconnect can reset an Arduino. Do not attach or move any servo on boot.
  Serial.println("SYNCNODE_TOUCH_V2_NO_BOOT_MOTION");
}
void loop() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\n');
  line.trim();
  if (line == "PING") { Serial.println("SYNCNODE_TOUCH_V2_NO_BOOT_MOTION"); return; }
  int x, y;
  char extra;
  if (sscanf(line.c_str(), "TAP %d %d %c", &x, &y, &extra) != 2 || x < 0 || x > 180 || y < 0 || y > 180) {
    Serial.println("ERR"); return;
  }
  if (!press.attached()) { press.write(UP); press.attach(11); }
  if (!sx.attached()) { sx.write(x); sx.attach(9); }
  if (!sy.attached()) { sy.write(y); sy.attach(10); }
  press.write(UP); sx.write(x); sy.write(y); delay(600);
  press.write(DOWN); delay(160); press.write(UP); delay(350);
  Serial.println("OK");
}
