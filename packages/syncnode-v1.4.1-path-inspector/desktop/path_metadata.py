"""Offline, syntax-only BIP44-style metadata policy. No wallet APIs."""
import re

def valid(value):
    if not isinstance(value, str) or len(value) > 128:
        return False
    parts = value.split('/')
    if len(parts) != 6 or parts[:2] != ['m', "44'"]:
        return False
    for i in range(2, 6):
        item = parts[i]
        if i <= 3:
            if not item.endswith("'"):
                return False
            item = item[:-1]
        if not re.fullmatch(r'0|[1-9][0-9]{0,9}', item) or int(item) > 2147483647:
            return False
        if i == 4 and item not in ('0', '1'):
            return False
    return True
