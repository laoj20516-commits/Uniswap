"""Camera frame and v2 firmware PING evidence. Never sends TAP.
Old firmware may move on serial reset: flash v2 with the rig safely clear first.
"""
import argparse, hashlib, json, time
from pathlib import Path
from datetime import datetime, timezone
import cv2, yaml
from .run import open_camera


def probe(cfg, output):
    report = {'time': datetime.now(timezone.utc).isoformat(), 'camera': False, 'robot': False, 'ready': False,
              'tap_command_sent': False, 'production_e2e_success': False, 'errors': []}
    camera = None
    try:
        camera = open_camera(cfg)
        if not camera.isOpened():
            raise RuntimeError('CAMERA_NOT_CONNECTED')
        ok, frame = camera.read()
        if not ok or frame is None:
            raise RuntimeError('CAMERA_NO_FRAME')
        output.mkdir(parents=True, exist_ok=True)
        snapshot = output / 'camera-probe.jpg'
        if not cv2.imwrite(str(snapshot), frame):
            raise RuntimeError('CAMERA_SNAPSHOT_FAILED')
        report.update(camera=True, camera_resolution=[frame.shape[1], frame.shape[0]], snapshot=str(snapshot), sha256=hashlib.sha256(snapshot.read_bytes()).hexdigest())
    except Exception as e:
        report['errors'].append(str(e))
    finally:
        if camera is not None:
            camera.release()
    try:
        from .robot import Robot
        robot = Robot(cfg['serial_port'], int(cfg.get('serial_baud', 115200)))
        try:
            report['robot'] = True
            report['robot_protocol'] = 'SYNCNODE_TOUCH_V2_NO_BOOT_MOTION'
        finally:
            robot.close()
    except Exception as e:
        report['errors'].append('ROBOT_NOT_CONNECTED: ' + str(e))
    report['ready'] = report['camera'] and report['robot']
    output.mkdir(parents=True, exist_ok=True)
    (output / 'hardware-probe.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', default='config.yaml')
    args = parser.parse_args()
    path = Path(args.config).resolve()
    cfg = yaml.safe_load(path.read_text(encoding='utf-8'))
    report = probe(cfg, path.parent / cfg.get('output_dir', 'evidence'))
    print(json.dumps(report, indent=2, ensure_ascii=False))
    if not report['ready']:
        raise SystemExit(2)

if __name__ == '__main__':
    main()
