/**
 * Public (desensitized) handoff status for PWA polling after Mac XPC clipboard read.
 * Never includes keystore, password, or clipboard contents.
 */
import {deriveHandoffStage,publicTaskView} from './handoff-state.mjs';
import {CLIPBOARD_TRANSPORT} from './clipboard-decode.mjs';

/**
 * @param {object} task
 * @param {object} [extra]
 */
export function buildPwaHandoffNotice(task,extra={}){
 const view=publicTaskView(task);
 const stage=view.stage||deriveHandoffStage(task);
 const xpcDone=['V3_RECEIVED','V3_VALIDATED','ECDH_DEPOSIT_COMPLETE','DEPOSIT_VERIFIED','OWNER_ADDRESS_VERIFIED','INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY']
  .includes(task.status);
 const needsPassword=task.status==='V3_VALIDATED'||task.status==='V3_RECEIVED';
 const xpcV3Ready=extra.xpcV3Ready===true||(needsPassword&&Boolean(extra.digestSha256));
 const passwordDepositReady=extra.passwordDepositReady===true
  ||(xpcV3Ready&&task.status==='V3_VALIDATED');
 const awaitingHolderAuth=task.status==='EXPORT_PAGE_READY';
 const privateKeyMode=task.importMode==='PRIVATE_KEY';
 const navPending=view.APPIUM_NAV_PENDING===true;

 let headline='等待导航';
 let hint='PWA 已锁定计划；Windows/Mac 将自动 NAV_ONLY 进入官方导出入口。';
 if(navPending){
  headline='设备导航中';
  hint='Appium NAV_ONLY 正在打开 TronLink 并进入目标钱包导出入口；认证前自动停止。';
 }else if(awaitingHolderAuth){
  headline='请在 TronLink 完成认证和导出';
  hint=privateKeyMode
   ?'导航已停在官方认证位置。完成认证并复制私钥后返回本页粘贴——不重新确认迁移计划；DeviceApproval 仍保留。'
   :'在 TronLink 复制 Keystore 后，Mac 可经 RemoteXPC 读取；PWA 粘贴仍为可用备用路径。';
 }else if(xpcDone){
  headline=privateKeyMode?'私钥已交接 — 等待初始化':'V3 Keystore 已接收';
  hint=privateKeyMode
   ?'地址核对与加密备份已提交；等待 DeviceApproval / InitializeOnly / KeyVault。'
   :'请输入 Keystore 解密密码（password-deposit；不写入本地存储）。';
 }

 return {
  ok:true,
  taskId:view.taskId,
  status:view.status,
  stage,
  planLocked:view.planLocked===true,
  importMode:view.importMode||null,
  planHash:view.planHash||null,
  ownerBase58:view.ownerBase58||null,
  hybridClipboard:true,
  xpcV3Ready,
  passwordDepositReady,
  pasteRequired:!xpcDone&&awaitingHolderAuth,
  passwordRequired:needsPassword||extra.passwordRequired===true,
  AWAITING_HOLDER_AUTH:awaitingHolderAuth,
  NAV_ONLY_COMPLETE:view.NAV_ONLY_COMPLETE===true,
  APPIUM_NAV_PENDING:navPending,
  transport:extra.transport||null,
  digestSha256:typeof extra.digestSha256==='string'&&/^[0-9a-f]{64}$/i.test(extra.digestSha256)
   ?extra.digestSha256.toLowerCase()
   :null,
  digestPrefix:extra.digestSha256?String(extra.digestSha256).slice(0,12):view.digests?.v3?.slice?.(0,12)||null,
  backupHash:typeof extra.digestSha256==='string'&&/^[0-9a-f]{64}$/i.test(extra.digestSha256)
   ?extra.digestSha256.toLowerCase()
   :null,
  ui:{
   headline,
   jsonCheck:xpcDone?'通过':null,
   taskBind:xpcDone?'通过':null,
   showPasteButton:!xpcDone&&!privateKeyMode,
   showPrivateKeyPaste:awaitingHolderAuth&&privateKeyMode,
   showPasswordOnly:xpcDone&&!privateKeyMode,
   hint,
  },
  progress:{
   planLocked:view.planLocked===true||Boolean(view.planHash),
   deviceNavigation:view.NAV_ONLY_COMPLETE===true||awaitingHolderAuth||xpcDone,
   holderAuth:awaitingHolderAuth||xpcDone,
   deposit:['DEPOSIT_VERIFIED','OWNER_ADDRESS_VERIFIED','INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY'].includes(task.status),
   deviceApproval:['OWNER_ADDRESS_VERIFIED','INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY'].includes(task.status),
   initialize:['INITIALIZE_ONLY_COMPLETE','OWNER_KEYVAULT_INITIALIZED','OWNER_KEYVAULT_READY'].includes(task.status),
   vaultReady:task.status==='OWNER_KEYVAULT_READY',
  },
  fallbackTransport:CLIPBOARD_TRANSPORT.PWA_CLIPBOARD,
  productionDefault:CLIPBOARD_TRANSPORT.PWA_CLIPBOARD,
  plaintextPolicy:{
   macMaySeePlaintext:true,
   windowsReceivesViaEcdh:true,
   passwordViaSeparateEcdh:true,
   noClipboardHistory:true,
   noLocalStoragePassword:true,
  },
 };
}
