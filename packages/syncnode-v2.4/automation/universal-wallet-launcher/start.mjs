import {createServer} from './server.mjs';
const server=createServer();
const host=process.env.LAB_CONTAINER==='1'?'0.0.0.0':'127.0.0.1';
const port = process.env.LAB_CONTAINER === '1' ? 8799 : 8809;
server.listen(port, host, () => console.log('Wallet Launcher port ' + port));
for(const signal of ['SIGTERM','SIGINT']) process.once(signal,()=>{server.close(()=>process.exit(0));server.closeAllConnections();});
