package com.syncnode.test;
import org.json.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import android.util.Base64;

/** P-256 device approval only: no wallet secret, PRF or chain signing. */
final class DeviceApproval {
 static String canonical(Object value) throws Exception {
  if(value==null||value==JSONObject.NULL)return "null";
  if(value instanceof String)return JSONObject.quote((String)value);
  if(value instanceof Boolean||value instanceof Integer||value instanceof Long)return value.toString();
  if(value instanceof JSONArray){JSONArray a=(JSONArray)value;ArrayList<String> out=new ArrayList<>();for(int i=0;i<a.length();i++)out.add(canonical(a.get(i)));return "["+String.join(",",out)+"]";}
  if(value instanceof JSONObject){JSONObject o=(JSONObject)value;TreeSet<String> keys=new TreeSet<>();Iterator<String> it=o.keys();while(it.hasNext())keys.add(it.next());ArrayList<String> out=new ArrayList<>();for(String k:keys)out.add(JSONObject.quote(k)+":"+canonical(o.get(k)));return "{"+String.join(",",out)+"}";}
  throw new Exception("Unsupported canonical JSON type");
 }
 private static String text(JSONObject o,String key){Object v=o.opt(key);return v instanceof String?(String)v:null;}
 static ApprovalReview.Fields fields(JSONObject request){
  ApprovalReview.Fields f=new ApprovalReview.Fields();
  f.requestDeviceId=text(request,"deviceId");f.requestOwner=text(request,"ownerAddress");f.workflowId=text(request,"workflowId");
  f.expiresAt=request.optLong("expiresAt",0);
  JSONObject plan=request.optJSONObject("plan");
  if(plan!=null){
   f.planId=text(plan,"id");f.walletAddress=text(plan,"walletAddress");
   f.purposePresent=plan.has("purpose");f.purpose=text(plan,"purpose");
   f.planDeviceId=text(plan,"deviceId");f.ownerBase58=text(plan,"ownerBase58");
  }
  return f;
 }
 static ApprovalReview review(JSONObject request,String deviceId){return ApprovalReview.of(fields(request),deviceId,System.currentTimeMillis());}
 static JSONObject approve(JSONObject request,String deviceId,PrivateKey key) throws Exception {
  ApprovalReview review=review(request,deviceId);
  if(!review.approvable)throw new Exception("Approval refused: "+review.message);
  JSONObject plan=request.getJSONObject("plan");
  byte[] hash=MessageDigest.getInstance("SHA-256").digest(canonical(plan).getBytes(StandardCharsets.UTF_8));StringBuilder hex=new StringBuilder();for(byte b:hash)hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
  if(!request.getString("planHash").equals(hex.toString())||!plan.getString("id").equals(request.getString("workflowId"))||!plan.getString("walletAddress").equals(request.getString("ownerAddress")))throw new Exception("Plan integrity mismatch");
  JSONObject payload=new JSONObject().put("domain","SyncNode.V25.DeviceApproval").put("deviceId",deviceId).put("workflowId",request.getString("workflowId")).put("ownerAddress",request.getString("ownerAddress")).put("planHash",request.getString("planHash")).put("nonce",request.getString("nonce")).put("expiresAt",request.getLong("expiresAt"));
  Signature sig=Signature.getInstance("SHA256withECDSA");sig.initSign(key);sig.update(canonical(payload).getBytes(StandardCharsets.UTF_8));byte[] signed=sig.sign();payload.remove("domain");payload.put("signature",Base64.encodeToString(signed,Base64.NO_WRAP));return payload;
 }
}
