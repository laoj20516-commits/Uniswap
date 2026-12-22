import unittest
from copy import deepcopy
from run_docker_acceptance import host_checks, report_pass
from acceptance import report, verify_checksum

GOOD={'HostConfig':{'ReadonlyRootfs':True,'NetworkMode':'none','Privileged':False,'CapDrop':['ALL'],
                    'SecurityOpt':['no-new-privileges:true'],'PublishAllPorts':False,'IpcMode':'private'},
      'Config':{'User':'65534:65534'},'Mounts':[]}

class HostPolicyTests(unittest.TestCase):
    def test_positive_fixture(self): self.assertTrue(all(host_checks(GOOD).values()))
    def test_missing_inspect(self): self.assertFalse(all(host_checks({}).values()))
    def test_writable_root(self):
        a=deepcopy(GOOD); a['HostConfig']['ReadonlyRootfs']=False
        self.assertFalse(host_checks(a)['readonly_root'])
    def test_network_bridge(self):
        a=deepcopy(GOOD); a['HostConfig']['NetworkMode']='bridge'
        self.assertFalse(host_checks(a)['network_none'])
    def test_host_bind(self):
        a=deepcopy(GOOD); a['Mounts']=[{'Type':'bind','Destination':'/tmp'}]
        self.assertFalse(host_checks(a)['no_host_mounts'])
    def test_root_user(self):
        a=deepcopy(GOOD); a['Config']['User']='0'
        self.assertFalse(host_checks(a)['non_root_user'])
    def test_privileged(self):
        a=deepcopy(GOOD); a['HostConfig']['Privileged']=True
        self.assertFalse(host_checks(a)['no_privileged'])
    def test_host_namespace(self):
        a=deepcopy(GOOD); a['HostConfig']['PidMode']='host'
        self.assertFalse(host_checks(a)['no_host_namespaces'])
    def test_local_report_rejected(self): self.assertFalse(report_pass(report()))
    def test_empty_report_rejected(self): self.assertFalse(report_pass({}))
