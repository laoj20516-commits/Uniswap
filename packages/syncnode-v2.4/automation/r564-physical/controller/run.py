"""LEGACY demo path (open + allow taps). Not a R5.64 production entry.

Production navigation uses controller.r562_navigation + r563_safety.
Enable only with SYNCNODE_R564_LEGACY_DEMO=1 for lab demos.
"""
import argparse
import hashlib
import json
import os
import time
from datetime import datetime, timezone
from pathlib import Path
import cv2
import yaml
from .robot import Robot
from .vision import locate, image_to_servo


def open_camera(cfg):
    """Open a network camera (RTSP/HTTP MJPEG) or optional local camera."""
    source = cfg.get("camera_url")
    if source:
        if not str(source).startswith(("rtsp://", "rtsps://", "http://", "https://")):
            raise ValueError("INVALID_NETWORK_CAMERA_URL")
        return cv2.VideoCapture(str(source), cv2.CAP_FFMPEG, [
            cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 8000,
            cv2.CAP_PROP_READ_TIMEOUT_MSEC, 8000,
        ])
    if "camera_index" in cfg:
        return cv2.VideoCapture(int(cfg["camera_index"]), cv2.CAP_DSHOW if __import__("os").name == "nt" else cv2.CAP_ANY)
    raise ValueError("CAMERA_SOURCE_NOT_CONFIGURED")


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--config', default='config.yaml')
    p.add_argument('--probe', action='store_true', help='Check actual camera/robot connection, no taps')
    args = p.parse_args()
    if os.environ.get('SYNCNODE_R564_LEGACY_DEMO') != '1' and not args.probe:
        raise SystemExit(
            'LEGACY_DEMO_DISABLED: use python -m controller.r562_navigation; '
            'set SYNCNODE_R564_LEGACY_DEMO=1 only for non-production lab demos'
        )
    config_path = Path(args.config).resolve()
    cfg = yaml.safe_load(config_path.read_text(encoding='utf-8'))
    root = config_path.parent
    output = root / cfg.get('output_dir', 'evidence')
    output.mkdir(parents=True, exist_ok=True)
    camera = open_camera(cfg)
    if not camera.isOpened():
        raise SystemExit('CAMERA_NOT_CONNECTED')
    robot = None
    report = {'started_at': datetime.now(timezone.utc).isoformat(), 'probe': args.probe, 'events': [], 'result': 'NOT_VERIFIED',
              'production_e2e_success': False, 'legacy_demo': True}
    try:
        robot = Robot(cfg['serial_port'], int(cfg.get('serial_baud', 115200)))
        ok, frame = camera.read()
        if not ok:
            raise RuntimeError('CAMERA_NO_FRAME')
        report['camera_resolution'] = [int(frame.shape[1]), int(frame.shape[0])]
        report['robot_connected'] = True
        if args.probe:
            report['result'] = 'CAMERA_AND_ROBOT_CONNECTED'
            return
        approval = root / cfg['operator_approval_file']
        if not approval.is_file() or approval.read_text(encoding='utf-8').strip() != 'I_AUTHORIZE_THIS_PHYSICAL_TEST':
            raise RuntimeError('EXPLICIT_OPERATOR_APPROVAL_REQUIRED')
        if int(cfg.get('max_actions', 2)) != 2:
            raise RuntimeError('MAX_ACTIONS_MUST_EQUAL_TWO')
        # A local operator must approve each run. Consume the flag before acting.
        approval.unlink()
        templates = {}
        for name in ('open', 'allow'):
            path = root / cfg['templates'][name]
            templates[name] = cv2.imread(str(path))
            if templates[name] is None:
                raise RuntimeError(f'MISSING_TEMPLATE_{name.upper()}')
        states = ['open', 'allow']
        current = 0
        streak = 0
        previous = None
        deadline = time.monotonic() + float(cfg.get('max_seconds', 90))
        last_action = 0
        while current < len(states) and time.monotonic() < deadline:
            ok, frame = camera.read()
            if not ok:
                streak = 0
                time.sleep(0.1)
                continue
            state = states[current]
            detection = locate(frame, templates[state], float(cfg.get('confidence', 0.88)))
            if detection:
                point = (detection[0], detection[1])
                if previous and abs(previous[0] - point[0]) < 15 and abs(previous[1] - point[1]) < 15:
                    streak += 1
                else:
                    streak = 1
                previous = point
            else:
                streak = 0
                previous = None
            if streak < int(cfg.get('stable_frames', 4)) or time.monotonic() - last_action < float(cfg.get('cooldown_seconds', 3)):
                time.sleep(0.1)
                continue
            x, y = image_to_servo(point, cfg['calibration']['image_points'], cfg['calibration']['servo_points'])
            if not (0 <= x <= 180 and 0 <= y <= 180):
                raise RuntimeError('OUTSIDE_CALIBRATED_WORKSPACE')
            before = output / f'{current + 1}-{state}-before.png'
            cv2.imwrite(str(before), frame)
            robot.tap(x, y)
            report['events'].append({'prompt': state, 'camera_point': point, 'servo_angles': [x, y], 'image': str(before.name), 'sha256': hashlib.sha256(before.read_bytes()).hexdigest(), 'robot_ack': True})
            last_action = time.monotonic()
            current += 1
            streak = 0
            previous = None
            if current < len(states):
                time.sleep(float(cfg.get('cooldown_seconds', 3)))
        # A physical tap acknowledgement is not proof of wallet authorization.
        report['result'] = 'TAPS_EXECUTED_UNVERIFIED' if current == 2 else f'INCOMPLETE_{current}_OF_2'
        report['requires_manual_evidence_review'] = True
    except Exception as e:
        report['result'] = 'FAILED'
        report['error'] = str(e)
        raise
    finally:
        camera.release()
        if robot:
            robot.close()
        report['finished_at'] = datetime.now(timezone.utc).isoformat()
        (output / 'report.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
        print(json.dumps(report, indent=2, ensure_ascii=False))

if __name__ == '__main__':
    main()
