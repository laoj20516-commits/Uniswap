import unittest
from public_access import LOCAL_ORIGIN, AccessPolicy, parse_public_origin

PUBLIC = 'https://syncnode.tail99c1b6.ts.net:8443'


class ParsePublicOriginTests(unittest.TestCase):
    def test_unset_means_loopback_only(self):
        for value in (None, '', '   '):
            self.assertIsNone(parse_public_origin(value))

    def test_normalizes_case_trailing_slash_and_default_port(self):
        self.assertEqual(parse_public_origin('HTTPS://SyncNode.tail99c1b6.ts.net:8443/'), PUBLIC)
        self.assertEqual(parse_public_origin('https://syncnode.tail99c1b6.ts.net:443'), 'https://syncnode.tail99c1b6.ts.net')

    def test_rejects_malformed_origins(self):
        for value in ('http://syncnode.tail99c1b6.ts.net:8443', 'https://syncnode.tail99c1b6.ts.net:8443/lab',
                      'https://user:pw@syncnode.tail99c1b6.ts.net', 'https://syncnode.tail99c1b6.ts.net?x=1',
                      'https://syncnode.tail99c1b6.ts.net:99999', 'https://localhost', 'https://-bad.example',
                      'syncnode.tail99c1b6.ts.net'):
            with self.assertRaises(ValueError, msg=value):
                parse_public_origin(value)


class AccessPolicyTests(unittest.TestCase):
    def test_loopback_only_by_default(self):
        policy = AccessPolicy()
        self.assertTrue(policy.host_allowed('127.0.0.1:8765'))
        self.assertTrue(policy.origin_allowed(LOCAL_ORIGIN))
        for host in ('syncnode.tail99c1b6.ts.net:8443', 'localhost:8765', '127.0.0.1', '', None):
            self.assertFalse(policy.host_allowed(host), host)
        for origin in (PUBLIC, 'null', '', None):
            self.assertFalse(policy.origin_allowed(origin), origin)

    def test_public_origin_adds_exactly_that_host_and_origin(self):
        policy = AccessPolicy(PUBLIC)
        for host in ('127.0.0.1:8765', 'syncnode.tail99c1b6.ts.net:8443', 'syncnode.tail99c1b6.ts.net', 'SyncNode.tail99c1b6.ts.net:8443'):
            self.assertTrue(policy.host_allowed(host), host)
        for origin in (LOCAL_ORIGIN, PUBLIC):
            self.assertTrue(policy.origin_allowed(origin), origin)
        for host in ('syncnode.tail99c1b6.ts.net:10000', 'evil.ts.net:8443', 'syncnode.tail99c1b6.ts.net.evil.com'):
            self.assertFalse(policy.host_allowed(host), host)
        for origin in ('https://syncnode.tail99c1b6.ts.net', 'http://syncnode.tail99c1b6.ts.net:8443', 'https://evil.ts.net:8443'):
            self.assertFalse(policy.origin_allowed(origin), origin)


if __name__ == '__main__':
    unittest.main()
