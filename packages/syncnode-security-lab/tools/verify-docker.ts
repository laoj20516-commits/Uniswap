import{runDockerAcceptance}from'../src/docker-local.js';
if(!process.argv.includes('--confirm-local-permission-test'))throw Error('Pass --confirm-local-permission-test for the disclosed disposable-account permission test');
await runDockerAcceptance(true);
