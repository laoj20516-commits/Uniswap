package com.syncnode.test;

/** JVM driver for ApprovalReview: one case per argument, fields separated by '|', empty = absent. */
public final class ApprovalReviewCheck {
 private static String v(String s){return s.isEmpty()?null:s;}
 public static void main(String[] args){
  for(String arg:args){
   String[] p=arg.split("\\|",-1);
   if(p[0].equals("base58")){System.out.println(ApprovalReview.tronBase58(p[1]));continue;}
   ApprovalReview.Fields f=new ApprovalReview.Fields();
   f.requestDeviceId=v(p[0]);f.requestOwner=v(p[1]);f.workflowId=v(p[2]);f.planId=v(p[3]);f.walletAddress=v(p[4]);
   f.purposePresent=!p[5].isEmpty();f.purpose=p[5].equals("<non-string>")?null:v(p[5]);
   f.planDeviceId=v(p[6]);f.ownerBase58=v(p[7]);f.expiresAt=Long.parseLong(p[8]);
   ApprovalReview r=ApprovalReview.of(f,v(p[9]),Long.parseLong(p[10]));
   System.out.println(r.approvable+"\t"+r.title+"\t"+r.approveLabel+"\t"+r.message.replace("\n","\\n"));
  }
 }
}
