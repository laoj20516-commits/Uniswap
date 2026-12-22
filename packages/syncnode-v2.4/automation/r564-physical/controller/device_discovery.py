"""Passive discovery on the host running this module; never opens or moves hardware."""
import json
import platform
import subprocess

from serial.tools import list_ports


def windows_cameras():
    if platform.system() != 'Windows':
        return [], 'WINDOWS_PNP_UNAVAILABLE'
    command = (
        "@(Get-PnpDevice -PresentOnly -ErrorAction Stop | "
        "Where-Object { $_.Class -in @('Camera','Image') } | "
        "Select-Object FriendlyName,Status,Class) | ConvertTo-Json -Compress"
    )
    result = subprocess.run(
        ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', command],
        capture_output=True, timeout=15, encoding='utf-8', errors='replace',
    )
    if result.returncode:
        raise RuntimeError('CAMERA_ENUMERATION_FAILED')
    rows = json.loads(result.stdout.strip() or '[]')
    return rows if isinstance(rows, list) else [rows], None


def discover_devices():
    report = {
        'scope': 'HOST_RUNNING_THIS_COMMAND_ONLY',
        'remote_phone_site_discovered': False,
        'controllers': [], 'cameras': [], 'errors': [],
        'actuator_model': None,
        'actuator_reason': 'SERVO_OR_MECHANICAL_MODEL_NOT_EXPOSED_BY_SERIAL_ENUMERATION',
        'serial_opened': False, 'taps_executed': False,
        'auto_configured': False, 'ready_for_execution': False,
    }
    try:
        for port in list_ports.comports():
            vid, pid = getattr(port, 'vid', None), getattr(port, 'pid', None)
            manufacturer = getattr(port, 'manufacturer', None)
            product = getattr(port, 'product', None)
            report['controllers'].append({
                'port': port.device, 'reported_manufacturer': manufacturer,
                'reported_product': product, 'description': port.description,
                'vid': f'{vid:04X}' if vid is not None else None,
                'pid': f'{pid:04X}' if pid is not None else None,
                'model_verified': False,
                'adapter_candidate': 'controller.robot.Robot',
                'adapter_status': 'REQUIRES_SYNCNODE_TOUCH_V2_PROTOCOL_PROBE',
            })
    except Exception:
        report['errors'].append('SERIAL_ENUMERATION_FAILED')
    try:
        cameras, unavailable = windows_cameras()
        report['cameras'] = [{
            'reported_name': row.get('FriendlyName'), 'status': row.get('Status'),
            'adapter_candidate': 'controller.run.open_camera',
            'camera_index': None,
            'adapter_status': 'REQUIRES_SOURCE_SELECTION_AND_FRAME_CHECK',
        } for row in cameras]
        if unavailable:
            report['errors'].append(unavailable)
    except Exception:
        report['errors'].append('CAMERA_ENUMERATION_FAILED')
    report['next_steps'] = [
        'Run this inventory on a computer physically connected to the user site devices.',
        'Verify controller firmware before opening serial; old firmware can move on reset.',
        'Select camera source and verify the complete phone screen is visible.',
        'Measure calibration and capture contextual templates before enabling taps.',
    ]
    return report
