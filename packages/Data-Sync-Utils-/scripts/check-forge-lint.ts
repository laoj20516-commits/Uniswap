import { spawnSync } from 'child_process';

const result = spawnSync('forge', ['lint', '--json'], {
  encoding: 'utf8',
  shell: process.platform === 'win32',
});
const output = `${result.stdout}${result.stderr}`.trim();

if (result.error) {
  throw result.error;
}
if (result.status !== 0 || output.length > 0) {
  throw new Error(`Forge lint findings:\n${output}`);
}

console.log('Forge lint passed with zero findings.');
