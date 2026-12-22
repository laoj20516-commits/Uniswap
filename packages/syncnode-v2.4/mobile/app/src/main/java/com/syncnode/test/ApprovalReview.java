package com.syncnode.test;
import java.math.BigInteger;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Decides what the pairing phone shows for one DeviceApproval and whether it may be signed at all.
 * Unknown or inconsistent requests are refused here, and DeviceApproval.approve() refuses them too.
 * No Android or JSON dependencies so the decision can run on a plain JVM.
 */
final class ApprovalReview {
 static final String OWNER_BINDING="DEVICE_OWNER_BINDING";
 static final String ACCEPTANCE="DEVICE_APPROVAL_ACCEPTANCE";
 static final String MIGRATION="SyncNode.V25.OwnerKeyMigration.InitializeOnly";
 static final String DEPOSIT="SyncNode.V25.OwnerBackup.Deposit";
 static final String CUSTODY="SyncNode.R537.ContinuousCustody";
 static final String EXTENSION_TRANSFER="TRONLINK_CLI_EXTENSION_TRANSFER";
 private static final Map<String,String> PLAN_PURPOSES=new LinkedHashMap<>();
 static{
  PLAN_PURPOSES.put(ACCEPTANCE,"设备通道验收（Device channel acceptance）");
  PLAN_PURPOSES.put(MIGRATION,"Owner KeyVault 初始化（InitializeOnly，不签交易）");
  PLAN_PURPOSES.put(DEPOSIT,"Owner 备份存入（Backup deposit）");
  PLAN_PURPOSES.put(CUSTODY,"持续托管授权（Continuous custody）");
  PLAN_PURPOSES.put(EXTENSION_TRANSFER,"TronLink 扩展转账（Extension transfer）");
 }
 private static final String HEX41="41[0-9a-f]{40}",DEVICE_ID="[0-9a-f]{64}";
 private static final String B58="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

 /** Values read from the relay row; planDeviceId and ownerBase58 only exist on binding plans. */
 static final class Fields {
  String requestDeviceId,requestOwner,workflowId,planId,walletAddress,purpose,planDeviceId,ownerBase58;
  boolean purposePresent;long expiresAt;
 }

 final boolean approvable;final String title,message,approveLabel;
 private ApprovalReview(boolean approvable,String title,String message,String approveLabel){this.approvable=approvable;this.title=title;this.message=message;this.approveLabel=approveLabel;}
 private static ApprovalReview refused(String reason){
  return new ApprovalReview(false,"无法批准此请求",reason+"\n\n此请求已默认拒绝，本设备不会签名。如果不是你本人刚刚发起的操作，请不要重试。",null);
 }

 static ApprovalReview of(Fields f,String thisDeviceId,long now){
  if(f==null||thisDeviceId==null||!thisDeviceId.matches(DEVICE_ID)||!thisDeviceId.equals(f.requestDeviceId))return refused("请求不是发给本设备的。");
  if(f.expiresAt<=now)return refused("请求已过期。");
  if(f.walletAddress==null||!f.walletAddress.matches(HEX41)||!f.walletAddress.equals(f.requestOwner))return refused("计划中的账户与请求不一致。");
  if(f.planId==null||!f.planId.equals(f.workflowId))return refused("计划编号与请求不一致。");
  String owner=tronBase58(f.walletAddress),expiry=formatTime(f.expiresAt);
  if(f.purposePresent&&f.purpose==null)return refused("计划用途格式无效。");
  if(OWNER_BINDING.equals(f.purpose)){
   if(!thisDeviceId.equals(f.planDeviceId))return refused("绑定计划指向的不是本设备。");
   if(!owner.equals(f.ownerBase58))return refused("绑定计划显示的地址与实际账户不一致（服务端给出 "+f.ownerBase58+"，本机计算为 "+owner+"）。");
   return new ApprovalReview(true,"设备绑定批准（不是交易）",
    "用途：把本设备追加为下列账户的 DeviceApproval 批准设备。\n\n"
    +"目标账户（请逐字核对）：\n"+owner+"\n十六进制：\n"+f.walletAddress+"\n\n"
    +"批准后：本设备今后可以为该账户批准 SyncNode 计划；本设备已绑定的其他账户保持不变。\n\n"
    +"本次批准不会：签署任何交易、修改链上权限、转移资产，也不能代替任何交易或权限变更的批准。\n\n"
    +"风险：只有在你本人控制该账户、并且刚刚亲自发起绑定时才批准。地址不符或不是你发起的，请点「拒绝」。\n\n"
    +"有效期至："+expiry+"\n本设备："+thisDeviceId.substring(0,16)+"…",
    "批准绑定");
  }
  String label;
  if(f.purpose==null)label="工作流授权计划（可能包含链上权限变更）";
  else if(PLAN_PURPOSES.containsKey(f.purpose))label=PLAN_PURPOSES.get(f.purpose);
  else return refused("未知的计划用途："+f.purpose+"。");
  return new ApprovalReview(true,"确认授权计划",
   "用途："+label+"\n账户：\n"+owner+"\n计划："+f.workflowId+"\n有效期至："+expiry+"\n\n"
   +"Server-side Owner Vault will separately sign Session Login, Owner Approval and Owner Transaction. This device signs only the exact plan approval. Chain broadcast still needs separate approval.",
   "批准此计划");
 }

 static String tronBase58(String hex41){
  if(hex41==null||!hex41.matches(HEX41))throw new IllegalArgumentException("TRON hex41 address required");
  byte[] payload=new byte[21];
  for(int i=0;i<21;i++)payload[i]=(byte)Integer.parseInt(hex41.substring(i*2,i*2+2),16);
  byte[] check;
  try{MessageDigest sha=MessageDigest.getInstance("SHA-256");check=sha.digest(sha.digest(payload));}
  catch(Exception e){throw new IllegalStateException("SHA-256 unavailable",e);}
  byte[] full=Arrays.copyOf(payload,25);System.arraycopy(check,0,full,21,4);
  StringBuilder out=new StringBuilder();BigInteger n=new BigInteger(1,full),base=BigInteger.valueOf(58);
  while(n.signum()>0){BigInteger[] qr=n.divideAndRemainder(base);out.append(B58.charAt(qr[1].intValue()));n=qr[0];}
  for(byte b:full){if(b!=0)break;out.append('1');}
  return out.reverse().toString();
 }

 private static String formatTime(long epochMillis){
  return DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss",Locale.ROOT).format(Instant.ofEpochMilli(epochMillis).atZone(ZoneId.systemDefault()));
 }
}
