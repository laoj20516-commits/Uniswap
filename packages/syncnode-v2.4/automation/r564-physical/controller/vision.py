import cv2
import numpy as np


def locate(frame, template, threshold):
    if template is None or frame is None:
        return None
    if template.shape[0] > frame.shape[0] or template.shape[1] > frame.shape[1]:
        return None
    f = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    t = cv2.cvtColor(template, cv2.COLOR_BGR2GRAY)
    result = cv2.matchTemplate(f, t, cv2.TM_CCOEFF_NORMED)
    _, score, _, top_left = cv2.minMaxLoc(result)
    if not np.isfinite(score) or score < threshold:
        return None
    h, w = template.shape[:2]
    return (top_left[0] + w / 2, top_left[1] + h / 2, float(score))


def image_to_servo(point, image_points, servo_points):
    src = np.asarray(image_points, dtype=np.float32)
    dst = np.asarray(servo_points, dtype=np.float32)
    if src.shape != (4, 2) or dst.shape != (4, 2):
        raise ValueError('Calibration needs four point pairs')
    matrix = cv2.getPerspectiveTransform(src, dst)
    result = cv2.perspectiveTransform(np.array([[point]], dtype=np.float32), matrix)
    return tuple(float(v) for v in result[0, 0])
