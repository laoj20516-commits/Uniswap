import json
from controller.pipeline import stage_status, run_pipeline

def test_never_claim_production_success():
    s = stage_status({'result':'TAPS_EXECUTED_UNVERIFIED'}, {'verified':True,'address':'T1'}, {'status':'CONNECTED','address':'T1','source':'TRONLINK_PROVIDER_CALLBACK'})
    assert not s['production_e2e_success']
    assert s['wallet_connection'] == 'EXTERNAL_CALLBACK_REPORTED'

def test_wrong_address_rejected():
    s = stage_status({'result':'TAPS_EXECUTED_UNVERIFIED'}, {'verified':True,'address':'T1'}, {'status':'CONNECTED','address':'T2','source':'TRONLINK_PROVIDER_CALLBACK'})
    assert s['wallet_connection'] == 'NOT_VERIFIED'

def test_local_approval_required(tmp_path):
    (tmp_path/'config.yaml').write_text('output_dir: evidence\ntron_address: OWNER\ntron_signer: SIGNER\n',encoding='utf-8')
    result=run_pipeline(tmp_path/'config.yaml',runner=lambda *a: (_ for _ in ()).throw(AssertionError('must not execute')))
    assert result['result']=='FAILED_CLOSED'
    assert 'OPERATOR_APPROVAL_REQUIRED' in result['error']
    assert (tmp_path/'evidence'/'pipeline-report.json').exists()

def test_probe_does_not_require_approval(tmp_path):
    (tmp_path/'config.yaml').write_text('output_dir: evidence\n',encoding='utf-8')
    def fake(cmd,cwd,timeout):
        (tmp_path/'evidence'/'report.json').write_text(json.dumps({'result':'CAMERA_AND_ROBOT_CONNECTED'}))
        return {'exit_code':0}
    result=run_pipeline(tmp_path/'config.yaml',probe_only=True,runner=fake)
    assert result['result']=='HARDWARE_PROBE_ONLY'
