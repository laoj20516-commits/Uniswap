"""Local field setup: inventory, frame/template capture, calibration and config validation.

No TAP command, wallet secrets, signing or broadcast capability.
"""
import argparse
import hashlib
import json
import math
import os
import re
import shutil
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

os.environ.setdefault('OPENCV_FFMPEG_LOGLEVEL', '-8')
import cv2
import numpy as np
import yaml
from serial.tools import list_ports
from .r563_safety import (
    OPERATOR_FLAG_NAVIGATION_ONLY,
    OPERATOR_FLAG_PROVIDER_UI,
    OPERATOR_FLAG_WC_SESSION,
    validate_config,
    validate_provider_ui_config,
    validate_wc_session_config,
    safe_path,
)
from .run import open_camera
from .vision import image_to_servo
from .device_discovery import discover_devices

ROOT = Path(__file__).resolve().parents[1]


def local_path(root, relative):
    root = Path(root).resolve()
    target = (root / relative).resolve()
    if not target.is_relative_to(root):
        raise ValueError('PATH_OUTSIDE_SITE_ROOT')
    return target


def write_new(root, name, text):
    target = local_path(root, name)
    target.parent.mkdir(parents=True, exist_ok=True)
    # Never silently replace a real site's configuration or calibration.
    with target.open('x', encoding='utf-8') as stream:
        stream.write(text)
    return str(target)


def ports():
    return [p.device for p in list_ports.comports()]


def inventory(root=ROOT):
    root = Path(root)
    return {'schema': 'r564-site-inventory-v1', 'time': datetime.now(timezone.utc).isoformat(),
            'serial_ports': ports(), 'ffmpeg_on_path': bool(shutil.which('ffmpeg')),
            'opencv_version': cv2.__version__, 'opencv_ffmpeg_backend': cv2.videoio_registry.hasBackend(cv2.CAP_FFMPEG),
            'camera_url_configured': bool(os.environ.get('R564_CAMERA_URL')),
            'navigation_config_present': (root / 'navigation.yaml').is_file(),
            'provider_ui_config_present': (root / 'provider-ui-taps.yaml').is_file(),
            'wc_session_config_present': (root / 'wc-session-taps.yaml').is_file(),
            'template_count': len(list((root / 'templates').glob('*.png'))),
            'owner_configured': bool(os.environ.get('DEVICE_APPROVAL_OWNER')),
            'signer_configured': bool(os.environ.get('SYNCNODE_SIGNER_BASE58')),
            'serial_opened': False, 'taps_executed': False, 'production_e2e_success': False,
            'auto_advance': False, 'device_discovery': discover_devices()}


def valid_address(address):
    """Validate public TRON Base58Check identity only; no key operations."""
    if not isinstance(address, str) or not re.fullmatch(r'T[1-9A-HJ-NP-Za-km-z]{33}', address):
        return False
    alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
    number = 0
    for c in address:
        number = number * 58 + alphabet.index(c)
    raw = number.to_bytes((number.bit_length() + 7) // 8, 'big')
    return (len(raw) == 25 and raw[0] == 0x41
            and hashlib.sha256(hashlib.sha256(raw[:-4]).digest()).digest()[:4] == raw[-4:])


def read_image(root, name):
    target = safe_path(Path(root), name)
    image = cv2.imread(str(target))
    if image is None:
        raise ValueError('IMAGE_UNREADABLE')
    return image


def capture(root, camera_url, output, camera_index=None):
    if camera_url and camera_index is not None:
        raise ValueError('SELECT_ONE_CAMERA_SOURCE')
    if camera_index is not None:
        if type(camera_index) is not int or camera_index < 0:
            raise ValueError('INVALID_CAMERA_INDEX')
        source = {'camera_index': camera_index}
    else:
        if not camera_url:
            raise ValueError('CAMERA_SOURCE_REQUIRED')
        node = urlsplit(camera_url)
        if node.scheme not in ('rtsp', 'rtsps', 'http', 'https') or not node.hostname:
            raise ValueError('INVALID_CAMERA_URL')
        source = {'camera_url': camera_url}
    target = local_path(root, output)
    if target.exists():
        raise FileExistsError('FRAME_ALREADY_EXISTS')
    camera = None
    try:
        camera = open_camera(source)
        if not camera.isOpened():
            raise RuntimeError('CAMERA_NOT_CONNECTED')
        ok, image = camera.read()
        if not ok or image is None:
            raise RuntimeError('CAMERA_NO_FRAME')
        target.parent.mkdir(parents=True, exist_ok=True)
        ok, data = cv2.imencode('.png', image)
        if not ok:
            raise RuntimeError('FRAME_ENCODE_FAILED')
        with target.open('xb') as stream:
            stream.write(data.tobytes())
        return {'frame': str(target), 'image_size': [image.shape[1], image.shape[0]],
                'sha256': hashlib.sha256(target.read_bytes()).hexdigest(), 'taps_executed': False}
    finally:
        if camera is not None:
            camera.release()


def template(root, image_name, name, roi=None, interactive=False):
    root = Path(root).resolve()
    if not re.fullmatch(r'[a-z][a-z0-9_-]{0,47}', name):
        raise ValueError('INVALID_TEMPLATE_NAME')
    image = read_image(root, image_name)
    if interactive:
        try:
            roi = cv2.selectROI('R564 template: select ordinary navigation only', image, False, False)
        finally:
            cv2.destroyAllWindows()
    if not roi or len(roi) != 4 or any(type(v) is not int for v in roi):
        raise ValueError('ROI_REQUIRED_X_Y_WIDTH_HEIGHT')
    x, y, w, h = roi
    if min(x, y) < 0 or min(w, h) < 12 or x+w > image.shape[1] or y+h > image.shape[0]:
        raise ValueError('ROI_OUTSIDE_FRAME_OR_TOO_SMALL')
    crop = image[y:y+h, x:x+w]
    if float(cv2.meanStdDev(cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY))[1][0][0]) < 8:
        raise ValueError('TEMPLATE_LOW_INFORMATION')
    target = local_path(root, f'templates/{name}.png')
    target.parent.mkdir(parents=True, exist_ok=True)
    ok, data = cv2.imencode('.png', crop)
    if not ok:
        raise RuntimeError('TEMPLATE_ENCODE_FAILED')
    with target.open('xb') as stream:
        stream.write(data.tobytes())
    return {'template': str(target.relative_to(root)), 'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
            'roi': list(roi), 'image_size': [image.shape[1], image.shape[0]]}


def validate_calibration(calibration):
    validate_config({'calibration': calibration, 'navigation_steps': [
        {'name': 'menu', 'template': 'templates/menu.png', 'after_template': 'templates/menu_opened.png'}]})
    size = calibration.get('image_size')
    if not isinstance(size, list) or len(size) != 2 or any(type(v) is not int or v < 12 for v in size):
        raise ValueError('CALIBRATION_IMAGE_SIZE_REQUIRED')
    src, dst = calibration['image_points'], calibration['servo_points']
    for x, y in src:
        if not (0 <= x < size[0] and 0 <= y < size[1]):
            raise ValueError('CALIBRATION_OUTSIDE_FRAME')
    matrix = cv2.getPerspectiveTransform(np.asarray(src, np.float32), np.asarray(dst, np.float32))
    if not np.isfinite(matrix).all() or np.linalg.matrix_rank(matrix) != 3:
        raise ValueError('DEGENERATE_SERVO_CALIBRATION')
    for expected, point in zip(dst, src):
        actual = image_to_servo(point, src, dst)
        if not all(math.isfinite(v) for v in actual) or max(abs(a-b) for a, b in zip(actual, expected)) > .1:
            raise ValueError('CALIBRATION_MAPPING_FAILED')
    return size


def validate_site(root, cfg, available_ports=None):
    track = cfg.get('track')
    if track == 'provider_ui_taps':
        validate_provider_ui_config(cfg)
        output_default = 'evidence-r564-provider-ui'
    elif track == 'wc_session_taps':
        validate_wc_session_config(cfg)
        output_default = 'evidence-r564-wc-session'
    else:
        validate_config(cfg)
        output_default = 'evidence-r562'
    camera = cfg.get('camera_url')
    index = cfg.get('camera_index')
    if camera and index is not None:
        raise ValueError('SELECT_ONE_CAMERA_SOURCE')
    if index is not None:
        if type(index) is not int or index < 0:
            raise ValueError('INVALID_CAMERA_INDEX')
    else:
        if not isinstance(camera, str) or not camera.strip():
            raise ValueError('CAMERA_SOURCE_REQUIRED')
        node = urlsplit(camera)
        if node.scheme not in ('rtsp', 'rtsps', 'http', 'https') or not node.hostname or node.hostname.endswith('.example') or node.hostname == 'example.com':
            raise ValueError('INVALID_CAMERA_URL')
    if not valid_address(cfg.get('tron_address')) or not valid_address(cfg.get('tron_signer')):
        raise ValueError('EXPLICIT_VALID_OWNER_AND_SIGNER_REQUIRED')
    if cfg['tron_address'] == cfg['tron_signer']:
        raise ValueError('OWNER_MUST_DIFFER_FROM_SIGNER')
    if cfg.get('serial_port') not in (ports() if available_ports is None else available_ports):
        raise ValueError('SERIAL_PORT_NOT_PRESENT')
    size = validate_calibration(cfg['calibration'])
    local_path(root, cfg.get('output_dir', output_default))
    for step in cfg['navigation_steps']:
        for key in ('template', 'after_template'):
            im = read_image(root, step[key])
            if min(im.shape[:2]) < 12 or im.shape[1] > size[0] or im.shape[0] > size[1]:
                raise ValueError('TEMPLATE_SIZE_INVALID')
            if float(cv2.meanStdDev(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY))[1][0][0]) < 8:
                raise ValueError('TEMPLATE_LOW_INFORMATION')
    return {'ok': True, 'track': track or 'navigation', 'image_size': size, 'steps': len(cfg['navigation_steps']),
            'serial_opened': False, 'taps_executed': False, 'production_e2e_success': False, 'auto_advance': False}


def arm_operator_flag(root, kind):
    """Write single-use operator flag. Never invents approval — caller must pass kind explicitly."""
    if kind == 'provider_ui':
        text = OPERATOR_FLAG_PROVIDER_UI
    elif kind == 'wc_session':
        text = OPERATOR_FLAG_WC_SESSION
    elif kind == 'navigation':
        text = OPERATOR_FLAG_NAVIGATION_ONLY
    else:
        raise ValueError('UNKNOWN_OPERATOR_FLAG_KIND')
    target = local_path(root, 'operator-approved.flag')
    if target.exists():
        raise FileExistsError('OPERATOR_FLAG_ALREADY_PRESENT')
    target.write_text(text + '\n', encoding='utf-8')
    return {
        'flag': str(target),
        'kind': kind,
        'consumed_by_next_run': True,
        'taps_executed': False,
        'production_e2e_success': False,
        'auto_advance': False,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=[
        'inventory', 'init', 'capture', 'template', 'calibrate', 'configure', 'validate', 'arm-flag',
    ])
    parser.add_argument('--root', default=str(ROOT))
    parser.add_argument('--camera-url', default=os.environ.get('R564_CAMERA_URL'))
    parser.add_argument('--camera-index', type=int)
    parser.add_argument('--image')
    parser.add_argument('--output')
    parser.add_argument('--name')
    parser.add_argument('--roi', nargs=4, type=int)
    parser.add_argument('--interactive', action='store_true')
    parser.add_argument('--input', default='site-input.json')
    parser.add_argument('--track', choices=['navigation', 'provider_ui', 'wc_session'], default='navigation')
    parser.add_argument('--kind', choices=['navigation', 'provider_ui', 'wc_session'], help='arm-flag kind')
    parser.add_argument('--image-points', help='JSON array ordered TL, TR, BL, BR')
    parser.add_argument('--servo-points', help='Measured servo coordinates as JSON; never generated automatically')
    args = parser.parse_args()
    root = Path(args.root).resolve()
    try:
        if args.action == 'inventory':
            result = inventory(root)
        elif args.action == 'init':
            if args.track == 'provider_ui':
                draft = {
                    'track': 'provider_ui_taps',
                    'camera_url': args.camera_url, 'camera_index': args.camera_index,
                    'serial_port': None, 'serial_baud': 115200,
                    'tron_address': os.environ.get('DEVICE_APPROVAL_OWNER'),
                    'tron_signer': os.environ.get('SYNCNODE_SIGNER_BASE58'),
                    'confidence': .94, 'stable_frames': 5, 'step_timeout': 25, 'cooldown_seconds': 2,
                    'output_dir': 'evidence-r564-provider-ui', 'calibration': 'calibration.json',
                    'navigation_steps': [
                        {'name': 'system_deeplink_continue', 'role': 'system_deeplink',
                         'template': 'templates/deeplink_continue.png',
                         'after_template': 'templates/deeplink_continued.png'},
                        {'name': 'provider_share_address_continue', 'role': 'provider_share_address',
                         'template': 'templates/provider_share_continue.png',
                         'after_template': 'templates/provider_share_continued.png'},
                    ],
                }
                out_name = args.input if args.input != 'site-input.json' else 'provider-ui-site-input.json'
                result = {
                    'draft': write_new(root, out_name, json.dumps(draft, indent=2)),
                    'ready': False, 'provider_ui_config_created': False,
                    'message': 'Fill real camera/serial/calibration/templates before configure; do not guess',
                }
            elif args.track == 'wc_session':
                draft = {
                    'track': 'wc_session_taps',
                    'camera_url': args.camera_url, 'camera_index': args.camera_index,
                    'serial_port': None, 'serial_baud': 115200,
                    'tron_address': os.environ.get('DEVICE_APPROVAL_OWNER'),
                    'tron_signer': os.environ.get('SYNCNODE_SIGNER_BASE58'),
                    'confidence': .94, 'stable_frames': 5, 'step_timeout': 25, 'cooldown_seconds': 2,
                    'output_dir': 'evidence-r564-wc-session', 'calibration': 'calibration.json',
                    'navigation_steps': [
                        {'name': 'wc_domain_continue', 'role': 'wc_domain',
                         'template': 'templates/wc_domain_continue.png',
                         'after_template': 'templates/wc_domain_continued.png'},
                        {'name': 'wc_pair_continue', 'role': 'wc_pair',
                         'template': 'templates/wc_pair_continue.png',
                         'after_template': 'templates/wc_pair_continued.png'},
                        {'name': 'wc_login_message_continue', 'role': 'wc_login_message',
                         'template': 'templates/wc_login_message_continue.png',
                         'after_template': 'templates/wc_login_message_continued.png'},
                    ],
                }
                out_name = args.input if args.input != 'site-input.json' else 'wc-session-site-input.json'
                result = {
                    'draft': write_new(root, out_name, json.dumps(draft, indent=2)),
                    'ready': False, 'wc_session_config_created': False,
                    'message': 'Fill real camera/serial/calibration/templates before configure; QR scan is holder/orientation, taps are post-scan only',
                }
            else:
                draft = {'camera_url': args.camera_url, 'camera_index': args.camera_index, 'serial_port': None, 'serial_baud': 115200,
                         'tron_address': os.environ.get('DEVICE_APPROVAL_OWNER'),
                         'tron_signer': os.environ.get('SYNCNODE_SIGNER_BASE58'),
                         'confidence': .94, 'stable_frames': 5, 'step_timeout': 25, 'cooldown_seconds': 2,
                         'output_dir': 'evidence-r562', 'calibration': 'calibration.json', 'navigation_steps': []}
                result = {'draft': write_new(root, args.input, json.dumps(draft, indent=2)),
                          'ready': False, 'navigation_config_created': False, 'message': 'Fill real site data before configure'}
        elif args.action == 'capture':
            result = capture(root, args.camera_url, args.output or 'frames/site.png', args.camera_index)
        elif args.action == 'template':
            result = template(root, args.image, args.name, args.roi, args.interactive)
        elif args.action == 'calibrate':
            image = read_image(root, args.image)
            points = json.loads(args.image_points) if args.image_points else []
            if args.interactive:
                points = []
                view = image.copy()
                def clicked(event, x, y, flags, userdata):
                    if event == cv2.EVENT_LBUTTONDOWN and len(points) < 4:
                        points.append([x, y])
                        cv2.circle(view, (x, y), 5, (0, 255, 0), -1)
                try:
                    cv2.namedWindow('R564: TL TR BL BR; Enter accepts; Escape cancels')
                    cv2.setMouseCallback('R564: TL TR BL BR; Enter accepts; Escape cancels', clicked)
                    while True:
                        cv2.imshow('R564: TL TR BL BR; Enter accepts; Escape cancels', view)
                        key = cv2.waitKey(50)
                        if key == 27:
                            raise ValueError('CALIBRATION_CANCELLED')
                        if key in (10, 13) and len(points) == 4:
                            break
                finally:
                    cv2.destroyAllWindows()
            calibration = {'image_points': points, 'servo_points': json.loads(args.servo_points),
                           'image_size': [image.shape[1], image.shape[0]]}
            # Reuse production geometry rules; no motion is used to collect points.
            validate_calibration(calibration)
            result = {'calibration_file': write_new(root, args.output or 'calibration.json', json.dumps(calibration, indent=2)), 'taps_executed': False}
        elif args.action == 'arm-flag':
            if not args.kind:
                raise ValueError('OPERATOR_FLAG_KIND_REQUIRED')
            result = arm_operator_flag(root, args.kind)
        else:
            if args.track == 'provider_ui':
                default_cfg = 'provider-ui-taps.yaml'
            elif args.track == 'wc_session':
                default_cfg = 'wc-session-taps.yaml'
            else:
                default_cfg = 'navigation.yaml'
            config_path = local_path(root, args.input if args.action == 'configure' else default_cfg)
            raw = config_path.read_text(encoding='utf-8-sig')
            cfg = json.loads(raw) if config_path.suffix.lower() == '.json' else yaml.safe_load(raw)
            if isinstance(cfg.get('calibration'), str):
                cfg['calibration'] = json.loads(local_path(root, cfg['calibration']).read_text(encoding='utf-8-sig'))
            result = validate_site(root, cfg)
            if args.action == 'configure':
                if cfg.get('track') == 'provider_ui_taps':
                    out_name = 'provider-ui-taps.yaml'
                elif cfg.get('track') == 'wc_session_taps':
                    out_name = 'wc-session-taps.yaml'
                else:
                    out_name = 'navigation.yaml'
                result['config'] = write_new(root, out_name, yaml.safe_dump(cfg, allow_unicode=True, sort_keys=False))
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except Exception as error:
        # Never print a camera URL or arbitrary library exception containing credentials.
        code = str(error) if re.fullmatch(r'[A-Z][A-Z0-9_]+', str(error)) else type(error).__name__.upper()
        print(json.dumps({'ok': False, 'code': code, 'taps_executed': False, 'production_e2e_success': False}))
        raise SystemExit(2)


if __name__ == '__main__':
    if hasattr(cv2, 'setLogLevel'):
        cv2.setLogLevel(0)
    main()
