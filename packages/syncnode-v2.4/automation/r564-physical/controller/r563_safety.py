"""R5.63 physical-navigation safety gates; never handles wallet secrets or consent.

Ordinary navigation (validate_config) rejects all SENSITIVE tokens.
Gated Provider UI track (validate_provider_ui_config) only allows an exact step
allowlist under I_AUTHORIZE_PROVIDER_UI_TAPS_UNVERIFIED — still hard-blocks
password / export / Active#3 sign / seed paths.

Gated WC session track (validate_wc_session_config) allows only post-scan TronLink
WalletConnect continue taps under I_AUTHORIZE_WC_SESSION_TAPS_UNVERIFIED — still
hard-blocks password / export / Active#3 / seed; never PRODUCTION_E2E_SUCCESS.
"""
import math
from pathlib import Path

SENSITIVE = ('allow','approve','authorize','confirm','export','backup','seed','private',
             'password','sign','transfer','send','permission','wallet','recovery',
             'keystore','mnemonic','secret','withdraw','transaction','grant')

# Still forbidden even on the Provider UI track (holder must do these).
HARD_BLOCK = ('export','backup','seed','private','password','sign','transfer','send',
              'recovery','keystore','mnemonic','secret','withdraw','transaction','grant',
              'approve','authorize','confirm','permission')

# WC session track still forbids secrets / chain consent; login-message continue is allowlisted by name only.
WC_SESSION_HARD_BLOCK = ('export','backup','seed','private','password','transfer','send',
              'recovery','keystore','mnemonic','secret','withdraw','transaction','grant',
              'permission','active3','active_3')

# Exact step names only — map to system Deep Link "打开" and TronLink account-share "允许".
# Do not put the words allow/open/wallet into step names (keeps ordinary nav filters honest).
PROVIDER_UI_STEP_ALLOWLIST = frozenset({
    'system_deeplink_continue',
    'provider_share_address_continue',
})

# Post-scan TronLink WC: unknown-domain continue → pair connect → login message continue.
WC_SESSION_STEP_ALLOWLIST = frozenset({
    'wc_domain_continue',
    'wc_pair_continue',
    'wc_login_message_continue',
})

OPERATOR_FLAG_NAVIGATION_ONLY = 'I_AUTHORIZE_NAVIGATION_ONLY'
OPERATOR_FLAG_PROVIDER_UI = 'I_AUTHORIZE_PROVIDER_UI_TAPS_UNVERIFIED'
OPERATOR_FLAG_WC_SESSION = 'I_AUTHORIZE_WC_SESSION_TAPS_UNVERIFIED'
STATUS_PROVIDER_UI_TAPS_UNVERIFIED = 'PROVIDER_UI_TAPS_UNVERIFIED'
STATUS_WC_SESSION_TAPS_UNVERIFIED = 'WC_SESSION_TAPS_UNVERIFIED'

def within_polygon(point, polygon):
    """Boundary-inclusive convex polygon test; rejects malformed geometry."""
    if len(polygon) != 4 or any(len(p) != 2 for p in polygon):
        raise ValueError('INVALID_CALIBRATION_POLYGON')
    signs = []
    for i in range(4):
        a, b = polygon[i], polygon[(i + 1) % 4]
        cross = (b[0]-a[0])*(point[1]-a[1])-(b[1]-a[1])*(point[0]-a[0])
        if abs(cross) > 1e-7: signs.append(cross > 0)
    return bool(signs) and all(s == signs[0] for s in signs)

def safe_path(root, relative):
    root = Path(root).resolve()
    p = (root / relative).resolve()
    if not p.is_relative_to(root) or not p.is_file():
        raise ValueError('TEMPLATE_NOT_FOUND_OR_OUTSIDE_ROOT')
    return p

def _validate_timing_and_calibration(cfg):
    if not .85 <= float(cfg.get('confidence', .94)) <= 1:
        raise ValueError('CONFIDENCE_TOO_LOW')
    if not 3 <= int(cfg.get('stable_frames', 5)) <= 20:
        raise ValueError('STABLE_FRAMES_OUT_OF_RANGE')
    if not 2 <= float(cfg.get('step_timeout', 25)) <= 60:
        raise ValueError('STEP_TIMEOUT_OUT_OF_RANGE')
    if not 1 <= float(cfg.get('cooldown_seconds', 2)) <= 30:
        raise ValueError('COOLDOWN_OUT_OF_RANGE')
    cal = cfg.get('calibration', {})
    for k in ('image_points','servo_points'):
        pts = cal.get(k)
        if not isinstance(pts, list) or len(pts) != 4 or any(not isinstance(p,list) or len(p)!=2 or any(type(v) not in (int,float) or not math.isfinite(v) for v in p) for p in pts):
            raise ValueError('INVALID_CALIBRATION_'+k)
    ordered = [cal['image_points'][i] for i in (0,1,3,2)]
    if not within_polygon(tuple(map(lambda x: sum(p[x] for p in ordered)/4,(0,1))), ordered):
        raise ValueError('INVALID_CALIBRATION_GEOMETRY')
    for p in cal['servo_points']:
        if not all(0 <= v <= 180 for v in p): raise ValueError('SERVO_CALIBRATION_OUT_OF_RANGE')

def validate_config(cfg):
    if not isinstance(cfg, dict): raise ValueError('CONFIG_NOT_OBJECT')
    if cfg.get('track') == 'provider_ui_taps':
        raise ValueError('USE_VALIDATE_PROVIDER_UI_CONFIG')
    if cfg.get('track') == 'wc_session_taps':
        raise ValueError('USE_VALIDATE_WC_SESSION_CONFIG')
    steps = cfg.get('navigation_steps')
    if not isinstance(steps, list) or not 1 <= len(steps) <= 12:
        raise ValueError('NAVIGATION_STEPS_REQUIRED_1_TO_12')
    _validate_timing_and_calibration(cfg)
    names=set()
    for step in steps:
        if not isinstance(step,dict): raise ValueError('INVALID_STEP')
        name=step.get('name','')
        if not isinstance(name,str) or not name or name in names or any(s in name.lower() for s in SENSITIVE):
            raise ValueError('UNSAFE_OR_DUPLICATE_STEP_NAME')
        names.add(name)
        for key in ('template','after_template'):
            path=step.get(key)
            if not isinstance(path,str) or not path or any(s in path.lower() for s in SENSITIVE):
                raise ValueError('UNSAFE_TEMPLATE_PATH')
        if step['template']==step['after_template']:
            raise ValueError('BEFORE_AFTER_TEMPLATE_IDENTICAL')
    return steps

def validate_provider_ui_config(cfg):
    """Gated Provider UI continue taps only. Still never password/export/sign."""
    if not isinstance(cfg, dict): raise ValueError('CONFIG_NOT_OBJECT')
    if cfg.get('track') != 'provider_ui_taps':
        raise ValueError('PROVIDER_UI_TRACK_REQUIRED')
    steps = cfg.get('navigation_steps')
    if not isinstance(steps, list) or not 1 <= len(steps) <= 4:
        raise ValueError('PROVIDER_UI_STEPS_REQUIRED_1_TO_4')
    _validate_timing_and_calibration(cfg)
    names = set()
    for step in steps:
        if not isinstance(step, dict): raise ValueError('INVALID_STEP')
        name = step.get('name', '')
        if not isinstance(name, str) or not name or name in names:
            raise ValueError('UNSAFE_OR_DUPLICATE_STEP_NAME')
        if name not in PROVIDER_UI_STEP_ALLOWLIST:
            raise ValueError('PROVIDER_UI_STEP_NOT_ALLOWLISTED')
        lower = name.lower()
        if any(s in lower for s in HARD_BLOCK):
            raise ValueError('PROVIDER_UI_HARD_BLOCK_STEP')
        names.add(name)
        for key in ('template', 'after_template'):
            path = step.get(key)
            if not isinstance(path, str) or not path:
                raise ValueError('UNSAFE_TEMPLATE_PATH')
            pl = path.lower()
            if any(s in pl for s in HARD_BLOCK) or any(s in pl for s in ('password', 'seed', 'mnemonic', 'keystore')):
                raise ValueError('UNSAFE_TEMPLATE_PATH')
            # Template filenames must not contain the banned UI words either.
            if any(s in pl for s in ('allow', 'approve', 'authorize', 'confirm', 'wallet', 'permission')):
                raise ValueError('UNSAFE_TEMPLATE_PATH')
        if step['template'] == step['after_template']:
            raise ValueError('BEFORE_AFTER_TEMPLATE_IDENTICAL')
    return steps

def validate_wc_session_config(cfg):
    """Gated WC session continue taps after QR scan. Never password/export/Active#3."""
    if not isinstance(cfg, dict): raise ValueError('CONFIG_NOT_OBJECT')
    if cfg.get('track') != 'wc_session_taps':
        raise ValueError('WC_SESSION_TRACK_REQUIRED')
    steps = cfg.get('navigation_steps')
    if not isinstance(steps, list) or not 1 <= len(steps) <= 3:
        raise ValueError('WC_SESSION_STEPS_REQUIRED_1_TO_3')
    _validate_timing_and_calibration(cfg)
    names = set()
    for step in steps:
        if not isinstance(step, dict): raise ValueError('INVALID_STEP')
        name = step.get('name', '')
        if not isinstance(name, str) or not name or name in names:
            raise ValueError('UNSAFE_OR_DUPLICATE_STEP_NAME')
        if name not in WC_SESSION_STEP_ALLOWLIST:
            raise ValueError('WC_SESSION_STEP_NOT_ALLOWLISTED')
        lower = name.lower()
        if any(s in lower for s in WC_SESSION_HARD_BLOCK):
            raise ValueError('WC_SESSION_HARD_BLOCK_STEP')
        names.add(name)
        for key in ('template', 'after_template'):
            path = step.get(key)
            if not isinstance(path, str) or not path:
                raise ValueError('UNSAFE_TEMPLATE_PATH')
            pl = path.lower()
            if any(s in pl for s in WC_SESSION_HARD_BLOCK):
                raise ValueError('UNSAFE_TEMPLATE_PATH')
            # Filenames must stay descriptive without secret/chain-consent tokens.
            if any(s in pl for s in ('password', 'seed', 'mnemonic', 'keystore', 'export', 'active3', 'permission')):
                raise ValueError('UNSAFE_TEMPLATE_PATH')
            if any(s in pl for s in ('approve', 'authorize', 'confirm', 'wallet', 'sign')):
                raise ValueError('UNSAFE_TEMPLATE_PATH')
        if step['template'] == step['after_template']:
            raise ValueError('BEFORE_AFTER_TEMPLATE_IDENTICAL')
    return steps
