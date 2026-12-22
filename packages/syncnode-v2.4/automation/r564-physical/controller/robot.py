"""Arduino USB serial protocol: TAP <servo_x> <servo_y>; device replies OK."""
import time
import serial

class Robot:
    def __init__(self, port, baud=115200):
        self.link = serial.Serial(port, baudrate=baud, timeout=3)
        time.sleep(2)
        self.link.reset_input_buffer()
        try:
            self.link.write(b'PING\n')
            answer = self.link.readline().decode('ascii', errors='replace').strip()
            if answer != 'SYNCNODE_TOUCH_V2_NO_BOOT_MOTION':
                raise RuntimeError('ROBOT_FIRMWARE_V2_REQUIRED')
        except Exception:
            self.link.close()
            raise

    def tap(self, x, y):
        x, y = int(round(x)), int(round(y))
        if not (0 <= x <= 180 and 0 <= y <= 180):
            raise ValueError('Servo coordinates out of range')
        self.link.write(f'TAP {x} {y}\n'.encode('ascii'))
        answer = self.link.readline().decode('ascii', errors='replace').strip()
        if answer != 'OK':
            raise RuntimeError(f'Robot did not acknowledge tap: {answer!r}')

    def close(self):
        self.link.close()
