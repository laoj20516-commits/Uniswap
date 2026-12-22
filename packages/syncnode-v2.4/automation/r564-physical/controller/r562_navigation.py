"""R5.62 bounded physical navigation, never taps wallet consent or secret export."""
import argparse, hashlib, json, time
from datetime import datetime, timezone
from pathlib import Path
import cv2, yaml
from .run import open_camera
from .robot import Robot
from .vision import locate, image_to_servo
from .r563_safety import validate_config, within_polygon, safe_path

FORBIDDEN = ('allow','approve','authorize','confirm','export','backup','seed','private','password','sign','transfer','send','permission','wallet')

def validate(cfg):
    steps = cfg.get('navigation_steps', [])
    if not isinstance(steps, list) or not 1 <= len(steps) <= 12:
        raise ValueError('NAVIGATION_STEPS_REQUIRED_1_TO_12')
    for step in steps:
        name = step.get('name','').lower()
        if not name or any(word in name for word in FORBIDDEN):
            raise ValueError('SENSITIVE_ACTION_NOT_AUTOMATABLE')
        if not step.get('template') or not step.get('after_template'):
            raise ValueError('BEFORE_AND_AFTER_TEMPLATES_REQUIRED')
    if not 0.8 <= float(cfg.get('confidence', 0.92)) <= 1:
        raise ValueError('CONFIDENCE_OUT_OF_RANGE')
    if int(cfg.get('stable_frames', 5)) < 3:
        raise ValueError('STABILITY_TOO_LOW')
    return steps

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--config',default='navigation.yaml')
    ap.add_argument('--probe',action='store_true')
    args=ap.parse_args()
    path=Path(args.config).resolve(); root=path.parent
    cfg=yaml.safe_load(path.read_text(encoding='utf-8'))
    steps=validate_config(cfg)
    out=root/cfg.get('output_dir','evidence-r562');out.mkdir(exist_ok=True,parents=True)
    report={'started_at':datetime.now(timezone.utc).isoformat(),'status':'NOT_STARTED','events':[],'production_e2e_success':False,'auto_advance':False}
    cam=None;robot=None
    try:
        templates={}
        for s in steps:
            for key in ('template','after_template'):
                p=safe_path(root,s[key])
                im=cv2.imread(str(p))
                if im is None or min(im.shape[:2])<12 or float(cv2.meanStdDev(cv2.cvtColor(im,cv2.COLOR_BGR2GRAY))[1][0][0])<8:raise ValueError('TEMPLATE_MISSING_OR_LOW_INFORMATION_'+str(p))
                templates[s[key]]=im
        cam=open_camera(cfg)
        if not cam.isOpened():raise RuntimeError('CAMERA_NOT_CONNECTED')
        robot=Robot(cfg['serial_port'],int(cfg.get('serial_baud',115200)))
        ok,frame=cam.read()
        if not ok:raise RuntimeError('CAMERA_NO_FRAME')
        calibrated_size = cfg['calibration'].get('image_size')
        def check_frame_size(frame):
            if calibrated_size and [frame.shape[1], frame.shape[0]] != calibrated_size:
                raise RuntimeError('CAMERA_RESOLUTION_CHANGED_RECALIBRATE')
        check_frame_size(frame)
        if args.probe:
            report['status']='PROBE_OK_NO_TAPS';return
        flag=root/'operator-approved.flag'
        if not flag.exists() or flag.read_text(encoding='utf-8').strip()!='I_AUTHORIZE_NAVIGATION_ONLY':
            raise RuntimeError('OPERATOR_APPROVAL_REQUIRED')
        flag.unlink()
        for idx,s in enumerate(steps):
            deadline=time.monotonic()+min(float(cfg.get('step_timeout',25)),60)
            streak=0;previous=None;found=None
            while time.monotonic()<deadline:
                ok,frame=cam.read()
                if not ok:streak=0;time.sleep(.15);continue
                check_frame_size(frame)
                found=locate(frame,templates[s['template']],float(cfg.get('confidence',.92)))
                if found and previous and abs(previous[0]-found[0])<10 and abs(previous[1]-found[1])<10:streak+=1
                else:streak=1 if found else 0
                previous=found
                if streak>=int(cfg.get('stable_frames',5)):break
                time.sleep(.1)
            else:raise RuntimeError('NAVIGATION_TEMPLATE_TIMEOUT_'+s['name'])
            x,y=image_to_servo(found[:2],cfg['calibration']['image_points'],cfg['calibration']['servo_points'])
            if not within_polygon(found[:2],[cfg['calibration']['image_points'][i] for i in (0,1,3,2)]):raise RuntimeError('OUTSIDE_IMAGE_CALIBRATION')
            if not (0<=x<=180 and 0<=y<=180):raise RuntimeError('OUTSIDE_CALIBRATION')
            before=out/f'{idx:02d}-before.png';cv2.imwrite(str(before),frame)
            robot.tap(x,y)
            deadline=time.monotonic()+min(float(cfg.get('step_timeout',25)),60)
            confirmed=False;streak=0
            while time.monotonic()<deadline:
                ok,frame=cam.read()
                if not ok:streak=0;time.sleep(.1);continue
                check_frame_size(frame)
                if locate(frame,templates[s['after_template']],float(cfg.get('confidence',.94))):streak+=1
                else:streak=0
                if streak>=int(cfg.get('stable_frames',5)):confirmed=True;break
                time.sleep(.15)
            report['events'].append({'step':s['name'],'confirmed':confirmed,'before_sha256':hashlib.sha256(before.read_bytes()).hexdigest()})
            if not confirmed:raise RuntimeError('POST_ACTION_VERIFICATION_FAILED_'+s['name'])
            time.sleep(max(float(cfg.get('cooldown_seconds',2)),1))
        report['status']='NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER'
    except Exception as e:
        report['status']='STOPPED';report['error']=str(e)
        raise
    finally:
        if cam:cam.release()
        if robot:robot.close()
        report['finished_at']=datetime.now(timezone.utc).isoformat()
        (out/'navigation-report.json').write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf-8')
        print(json.dumps(report,ensure_ascii=False,indent=2))
if __name__=='__main__':main()
