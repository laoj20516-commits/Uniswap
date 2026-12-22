'use strict';
// Terminal line input for the tl-* diagnostic scripts. Raw mode: hidden input is never echoed (not even as '*'), so a
// password or key never appears on screen or in terminal scrollback. Refuses non-interactive stdin: secrets must not
// come from pipes or files.

function inputError(code, message) {
  return Object.assign(new Error(message), { code });
}

/**
 * @param {string} promptText  written to stderr
 * @param {{ hidden?: boolean, stdin?: NodeJS.ReadStream, stderr?: NodeJS.WriteStream }} [opts]
 * @returns {Promise<string>}
 */
function readLine(promptText, { hidden = true, stdin = process.stdin, stderr = process.stderr } = {}) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    return Promise.reject(inputError('NOT_INTERACTIVE', '需要在交互式终端中输入（不接受管道或文件输入）'));
  }
  return new Promise((resolve, reject) => {
    const chars = [];
    // Terminal control sequences (bracketed-paste markers ESC[200~ / ESC[201~, arrow keys) are not input.
    // 0 = text, 1 = after ESC, 2 = inside a CSI sequence until its final byte.
    let escape = 0;
    const done = (err) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stderr.write('\n');
      if (err) reject(err);
      else resolve(chars.join(''));
    };
    const onData = (buf) => {
      for (const ch of buf.toString('utf8')) {
        if (escape === 1) {
          escape = ch === '[' ? 2 : 0;
          continue;
        }
        if (escape === 2) {
          if (ch >= '@' && ch <= '~') escape = 0;
          continue;
        }
        if (ch === '\u001b') {
          escape = 1;
          continue;
        }
        if (ch === '\u0003') return done(inputError('ABORTED', '已取消'));
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u007f' || ch === '\b') {
          if (chars.pop() !== undefined && !hidden) stderr.write('\b \b');
        } else if (ch >= ' ') {
          chars.push(ch);
          if (!hidden) stderr.write(ch);
        }
      }
      return undefined;
    };
    stderr.write(promptText);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

const askHidden = (promptText, opts = {}) => readLine(promptText, { ...opts, hidden: true });
const askVisible = (promptText, opts = {}) => readLine(promptText, { ...opts, hidden: false });

module.exports = { readLine, askHidden, askVisible };
