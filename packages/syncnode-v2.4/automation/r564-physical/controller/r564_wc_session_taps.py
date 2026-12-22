"""R5.64 gated WalletConnect session taps (post-QR TronLink continue buttons).

Requires single-use operator flag I_AUTHORIZE_WC_SESSION_TAPS_UNVERIFIED.
Never taps password / export / Active#3. Never sets PRODUCTION_E2E_SUCCESS or auto_advance.
Result status is always WC_SESSION_TAPS_UNVERIFIED.
QR acquisition is holder/orientation — this runner only taps allowlisted continue steps.
"""
import argparse
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path

import cv2
import yaml

from .run import open_camera
from .robot import Robot
from .vision import locate, image_to_servo
from .r563_safety import (
    OPERATOR_FLAG_WC_SESSION,
    STATUS_WC_SESSION_TAPS_UNVERIFIED,
    safe_path,
    validate_wc_session_config,
    within_polygon,
)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--config', default='wc-session-taps.yaml')
    ap.add_argument('--probe', action='store_true')
    args = ap.parse_args()
    path = Path(args.config).resolve()
    root = path.parent
    cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
    steps = validate_wc_session_config(cfg)
    out = root / cfg.get('output_dir', 'evidence-r564-wc-session')
    out.mkdir(exist_ok=True, parents=True)
    report = {
        'started_at': datetime.now(timezone.utc).isoformat(),
        'status': 'NOT_STARTED',
        'events': [],
        'production_e2e_success': False,
        'auto_advance': False,
        'track': 'WC_SESSION_TAPS',
        'note': (
            'Mechanical WC continue taps are unverified; desktop V2.5 session verification '
            'is separate via challenge signature. Never claims PRODUCTION_E2E_SUCCESS.'
        ),
    }
    cam = None
    robot = None
    try:
        templates = {}
        for s in steps:
            for key in ('template', 'after_template'):
                p = safe_path(root, s[key])
                im = cv2.imread(str(p))
                if (
                    im is None
                    or min(im.shape[:2]) < 12
                    or float(cv2.meanStdDev(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))[1][0][0]) < 8
                ):
                    raise ValueError('TEMPLATE_MISSING_OR_LOW_INFORMATION_' + str(p))
                templates[s[key]] = im
        cam = open_camera(cfg)
        if not cam.isOpened():
            raise RuntimeError('CAMERA_NOT_CONNECTED')
        robot = Robot(cfg['serial_port'], int(cfg.get('serial_baud', 115200)))
        ok, frame = cam.read()
        if not ok:
            raise RuntimeError('CAMERA_NO_FRAME')
        calibrated_size = cfg['calibration'].get('image_size')

        def check_frame_size(frame):
            if calibrated_size and [frame.shape[1], frame.shape[0]] != calibrated_size:
                raise RuntimeError('CAMERA_RESOLUTION_CHANGED_RECALIBRATE')

        check_frame_size(frame)
        if args.probe:
            report['status'] = 'PROBE_OK_NO_TAPS'
            return
        flag = root / 'operator-approved.flag'
        if not flag.exists() or flag.read_text(encoding='utf-8').strip() != OPERATOR_FLAG_WC_SESSION:
            raise RuntimeError('WC_SESSION_OPERATOR_APPROVAL_REQUIRED')
        flag.unlink()
        for idx, s in enumerate(steps):
            deadline = time.monotonic() + min(float(cfg.get('step_timeout', 25)), 60)
            streak = 0
            previous = None
            found = None
            while time.monotonic() < deadline:
                ok, frame = cam.read()
                if not ok:
                    streak = 0
                    time.sleep(0.15)
                    continue
                check_frame_size(frame)
                found = locate(frame, templates[s['template']], float(cfg.get('confidence', 0.92)))
                if found and previous and abs(previous[0] - found[0]) < 10 and abs(previous[1] - found[1]) < 10:
                    streak += 1
                else:
                    streak = 1 if found else 0
                previous = found
                if streak >= int(cfg.get('stable_frames', 5)):
                    break
                time.sleep(0.1)
            else:
                raise RuntimeError('WC_SESSION_TEMPLATE_TIMEOUT_' + s['name'])
            x, y = image_to_servo(
                found[:2],
                cfg['calibration']['image_points'],
                cfg['calibration']['servo_points'],
            )
            if not within_polygon(
                found[:2],
                [cfg['calibration']['image_points'][i] for i in (0, 1, 3, 2)],
            ):
                raise RuntimeError('OUTSIDE_IMAGE_CALIBRATION')
            if not (0 <= x <= 180 and 0 <= y <= 180):
                raise RuntimeError('OUTSIDE_CALIBRATION')
            before = out / f'{idx:02d}-before.png'
            cv2.imwrite(str(before), frame)
            robot.tap(x, y)
            deadline = time.monotonic() + min(float(cfg.get('step_timeout', 25)), 60)
            confirmed = False
            streak = 0
            while time.monotonic() < deadline:
                ok, frame = cam.read()
                if not ok:
                    streak = 0
                    time.sleep(0.1)
                    continue
                check_frame_size(frame)
                if locate(frame, templates[s['after_template']], float(cfg.get('confidence', 0.94))):
                    streak += 1
                else:
                    streak = 0
                if streak >= int(cfg.get('stable_frames', 5)):
                    confirmed = True
                    break
                time.sleep(0.15)
            report['events'].append({
                'step': s['name'],
                'role': s.get('role'),
                'confirmed': confirmed,
                'before_sha256': hashlib.sha256(before.read_bytes()).hexdigest(),
            })
            if not confirmed:
                raise RuntimeError('POST_ACTION_VERIFICATION_FAILED_' + s['name'])
            time.sleep(max(float(cfg.get('cooldown_seconds', 2)), 1))
        report['status'] = STATUS_WC_SESSION_TAPS_UNVERIFIED
    except Exception as e:
        report['status'] = 'STOPPED'
        report['error'] = str(e)
        raise
    finally:
        if cam:
            cam.release()
        if robot:
            robot.close()
        report['finished_at'] = datetime.now(timezone.utc).isoformat()
        (out / 'wc-session-taps-report.json').write_text(
            json.dumps(report, indent=2, ensure_ascii=False),
            encoding='utf-8',
        )
        print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
