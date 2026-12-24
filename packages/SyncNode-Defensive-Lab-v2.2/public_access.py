"""Which Host/Origin pairs the dashboard serves.

Loopback is always allowed. An operator may additionally publish the dashboard at one HTTPS origin
(SYNCNODE_LAB_PUBLIC_ORIGIN, e.g. a Tailscale Funnel mount). That origin has no extra login: anyone who
can load the page receives the operator token, exactly as on loopback.
"""
import re
from urllib.parse import urlsplit

LOCAL_ORIGIN = 'http://127.0.0.1:8765'
_HOST = re.compile(r'^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$')


def parse_public_origin(value):
    """Return the normalized https origin, None when unset, or raise ValueError when malformed."""
    if value is None or not value.strip():
        return None
    parts = urlsplit(value.strip())
    try:
        port = parts.port
    except ValueError:
        raise ValueError('invalid public origin port') from None
    host = (parts.hostname or '').lower()
    if parts.scheme != 'https' or not _HOST.match(host) or parts.username or parts.password \
            or parts.path not in ('', '/') or parts.query or parts.fragment:
        raise ValueError('public origin must be https://host[:port] without path')
    return 'https://' + host + ('' if port in (None, 443) else ':' + str(port))


class AccessPolicy:
    def __init__(self, public_origin=None):
        self.origins = {LOCAL_ORIGIN}
        self.hosts = {'127.0.0.1:8765'}
        if public_origin:
            parts = urlsplit(public_origin)
            self.origins.add(public_origin)
            # Reverse proxies may forward the public host with or without its port.
            self.hosts.update({parts.netloc, parts.hostname})

    def host_allowed(self, host):
        return isinstance(host, str) and host.lower() in self.hosts

    def origin_allowed(self, origin):
        return isinstance(origin, str) and origin.lower() in self.origins
