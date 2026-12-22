// ACL stand-in for local-wallet key / .env tests, keyed by file identity: a hard link shares its target's
// protection, as on NTFS. `calls` records each restrict with the file size at that moment.
import fs from 'node:fs';
import path from 'node:path';

export function fakeAcl({ failOn = null, onRestrict = null } = {}) {
  const protectedIds = new Set();
  const calls = [];
  const id = (t) => {
    const st = fs.statSync(t, { bigint: true });
    return `${st.dev}:${st.ino}`;
  };
  return {
    calls,
    restrict(t) {
      const st = fs.statSync(t);
      calls.push({ target: path.resolve(t), size: st.isFile() ? st.size : null });
      if (failOn && failOn(t)) throw Error('ACL restrict failed (test)');
      protectedIds.add(id(t));
      onRestrict?.(t);
    },
    inspect(t) {
      return { info: {}, problems: protectedIds.has(id(t)) ? [] : ['未限制访问权限'] };
    },
  };
}
