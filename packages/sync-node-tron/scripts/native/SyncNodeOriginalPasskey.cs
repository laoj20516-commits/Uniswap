using System;
using System.Text;
using System.Numerics;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Independent native WebAuthn client. No Chrome APIs, credential enumeration/export, or extension-origin spoofing.
public static class SyncNodeOriginalPasskey {
  public const string RpId = "chrome-extension://ibnejdfjmmkpcnlpebklmnkoeoihofec";
  public const string Origin = "syncnode-native://original-tronlink";
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct ClientData { public UInt32 version, size; public IntPtr json; [MarshalAs(UnmanagedType.LPWStr)] public string hash; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] public struct Credential { public UInt32 version, size; public IntPtr id; [MarshalAs(UnmanagedType.LPWStr)] public string type; }
  [StructLayout(LayoutKind.Sequential)] public struct Credentials { public UInt32 count; public IntPtr items; }
  [StructLayout(LayoutKind.Sequential)] public struct Extensions { public UInt32 count; public IntPtr items; }
  // Version 1 only: sufficient for an allowlisted credential + mandatory UV; no extensions or PRF.
  [StructLayout(LayoutKind.Sequential)] public struct Options { public UInt32 version, timeout; public Credentials credentials; public Extensions extensions; public UInt32 attachment, userVerification, flags; }
  [StructLayout(LayoutKind.Sequential)] public struct Assertion { public UInt32 version, authSize; public IntPtr auth; public UInt32 sigSize; public IntPtr sig; public Credential credential; public UInt32 userSize; public IntPtr user; }
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
  [DllImport("webauthn.dll", ExactSpelling=true)] static extern UInt32 WebAuthNGetApiVersionNumber();
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
  [DllImport("webauthn.dll", ExactSpelling=true)] static extern Int32 WebAuthNIsUserVerifyingPlatformAuthenticatorAvailable([MarshalAs(UnmanagedType.Bool)] out bool available);
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
  [DllImport("webauthn.dll", ExactSpelling=true, CharSet=CharSet.Unicode)] static extern Int32 WebAuthNAuthenticatorGetAssertion(IntPtr hwnd, string rpId, ref ClientData client, ref Options options, out IntPtr assertion);
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
  [DllImport("webauthn.dll", ExactSpelling=true)] static extern void WebAuthNFreeAssertion(IntPtr assertion);
  static JavaScriptSerializer Json() { return new JavaScriptSerializer { MaxJsonLength=32768, RecursionLimit=8 }; }
  static string B64(byte[] b) { return Convert.ToBase64String(b).TrimEnd('=').Replace('+','-').Replace('/','_'); }
  static byte[] Read(IntPtr p, UInt32 n, int max) { if(n==0 || n>max || p==IntPtr.Zero) throw new Exception("NATIVE_RESPONSE"); byte[] b=new byte[n]; Marshal.Copy(p,b,0,(int)n); return b; }
  static IntPtr Alloc(byte[] b) { IntPtr p=Marshal.AllocHGlobal(b.Length); Marshal.Copy(b,0,p,b.Length); return p; }
  static byte[] Hex(string s) { if(s==null || s.Length<2 || s.Length>8192 || s.Length%2!=0) throw new Exception("REQUEST"); byte[] b=new byte[s.Length/2]; for(int i=0;i<b.Length;i++) b[i]=Convert.ToByte(s.Substring(i*2,2),16); return b; }
  static void Stage(string stage) { Console.Error.WriteLine("STAGE_"+stage); Console.Error.Flush(); }
  static string AddressText(string owner) {
    byte[] body=Hex(owner), first, second;
    using(SHA256 sha=SHA256.Create()) { first=sha.ComputeHash(body);second=sha.ComputeHash(first); }
    byte[] checkedBytes=new byte[body.Length+4];Array.Copy(body,checkedBytes,body.Length);Array.Copy(second,0,checkedBytes,body.Length,4);
    byte[] little=new byte[checkedBytes.Length+1];for(int i=0;i<checkedBytes.Length;i++)little[i]=checkedBytes[checkedBytes.Length-i-1];
    BigInteger n=new BigInteger(little);string alphabet="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", result="";
    while(n>0){BigInteger rest;n=BigInteger.DivRem(n,58,out rest);result=alphabet[(int)rest]+result;}
    for(int i=0;i<checkedBytes.Length&&checkedBytes[i]==0;i++)result="1"+result;
    return result;
  }
  static object VisibilityProbe() {
    Application.EnableVisualStyles();bool shown=false;
    using(Form form=new Form())using(Timer timer=new Timer()) {
      form.Text="SyncNode window visibility check (no authentication)";form.Width=580;form.Height=190;form.StartPosition=FormStartPosition.CenterScreen;form.ShowInTaskbar=true;
      form.Controls.Add(new Label {Dock=DockStyle.Fill,Padding=new Padding(18),Text="Window visibility check only. No wallet or credential is accessed. This window closes automatically."});
      form.Shown+=(sender,e)=>{shown=form.Visible;form.BringToFront();form.Activate();timer.Interval=12000;timer.Start();};
      timer.Tick+=(sender,e)=>{timer.Stop();form.Close();};form.ShowDialog();
    }
    return new {userInterfaceShown=shown,credentialAccessed=false,authenticationRequested=false};
  }
  static object Probe() {
    bool available=false; UInt32 api=WebAuthNGetApiVersionNumber(); Int32 hr=WebAuthNIsUserVerifyingPlatformAuthenticatorAvailable(out available);
    return new { supported=api>0, apiVersion=api, platformAuthenticatorAvailable=hr==0 && available, clientOrigin=Origin,
      pointerSize=IntPtr.Size, clientSize=Marshal.SizeOf(typeof(ClientData)), credentialSize=Marshal.SizeOf(typeof(Credential)), optionsSize=Marshal.SizeOf(typeof(Options)), assertionSize=Marshal.SizeOf(typeof(Assertion)),
      userInterfaceShown=false, credentialAccessed=false, addressEncodingSelfTest=AddressText("41b815f43e0bfdd3323bb626075af82863df33250f")=="TSkZdkY7VSkMGto9gisVnxhKFgiGcJzbF7" };
  }
  static object Get(Dictionary<string,object> request) {
    if(request.Count!=3 || !request.ContainsKey("challenge") || !request.ContainsKey("credentialIdHex") || !request.ContainsKey("owner")) throw new Exception("REQUEST");
    string challenge=request["challenge"] as string, owner=request["owner"] as string;
    if(challenge==null || challenge.Length!=43 || !System.Text.RegularExpressions.Regex.IsMatch(challenge,"^[A-Za-z0-9_-]{43}$") || owner==null || !System.Text.RegularExpressions.Regex.IsMatch(owner,"^41[0-9a-f]{40}$")) throw new Exception("REQUEST");
    byte[] credentialId=Hex(request["credentialIdHex"] as string);
    string json=Json().Serialize(new { type="webauthn.get", challenge=challenge, origin=Origin, crossOrigin=false });
    byte[] client=Encoding.UTF8.GetBytes(json); IntPtr pClient=IntPtr.Zero,pId=IntPtr.Zero,pCredential=IntPtr.Zero,pAssertion=IntPtr.Zero;
    Application.EnableVisualStyles();
    using(Form form=new Form()) {
      form.Text="SyncNode — original TronLink credential authorization"; form.Width=600; form.Height=300; form.StartPosition=FormStartPosition.CenterScreen;form.ShowInTaskbar=true;
      form.Shown+=(sender,e)=>{Stage("UI_SHOWN");form.BringToFront();form.Activate();};
      Label label=new Label { Dock=DockStyle.Fill, Padding=new Padding(18), Text="SyncNode requests your existing TronLink passkey.\r\n\r\nAccount: "+AddressText(owner)+"\r\nHex: "+owner+"\r\nPurpose: unlock the imported local encrypted wallet only.\r\nThis does not approve a transfer or export the passkey private key." };
      Button approve=new Button { Dock=DockStyle.Bottom, Height=42, Text="Authorize Windows Hello / security key" };
      Button cancel=new Button { Dock=DockStyle.Bottom, Height=34, Text="Cancel", DialogResult=DialogResult.Cancel };
      form.Controls.Add(label);form.Controls.Add(approve);form.Controls.Add(cancel);form.CancelButton=cancel;
      object result=null; Exception failure=null;
      approve.Click+=(sender,e)=>{
        Stage("USER_APPROVED");approve.Enabled=false;cancel.Enabled=false;
        try {
          pClient=Alloc(client);pId=Alloc(credentialId);
          Credential cred=new Credential { version=1,size=(UInt32)credentialId.Length,id=pId,type="public-key" };
          pCredential=Marshal.AllocHGlobal(Marshal.SizeOf(typeof(Credential)));Marshal.StructureToPtr(cred,pCredential,false);
          ClientData cd=new ClientData {version=1,size=(UInt32)client.Length,json=pClient,hash="SHA-256"};
          Options opts=new Options { version=1,timeout=60000,credentials=new Credentials {count=1,items=pCredential},extensions=new Extensions(),attachment=0,userVerification=1,flags=0 };
          Stage("AUTHENTICATOR_STARTED");
          Int32 hr=WebAuthNAuthenticatorGetAssertion(form.Handle,RpId,ref cd,ref opts,out pAssertion);
          Stage("AUTHENTICATOR_RETURNED");
          if(hr!=0) throw new Exception("NATIVE_REJECTED_"+unchecked((UInt32)hr).ToString("x8"));
          Assertion a=(Assertion)Marshal.PtrToStructure(pAssertion,typeof(Assertion));
          byte[] user=Read(a.user,a.userSize,64); if(user.Length!=32) { Array.Clear(user,0,user.Length);throw new Exception("USER_HANDLE_UNAVAILABLE"); }
          try { result=new { credentialId=B64(Read(a.credential.id,a.credential.size,4096)),authenticatorData=B64(Read(a.auth,a.authSize,4096)),signature=B64(Read(a.sig,a.sigSize,512)),userHandle=B64(user),clientDataJSON=B64(client) }; }
          finally {Array.Clear(user,0,user.Length);}
          form.DialogResult=DialogResult.OK;
        } catch(Exception ex) { failure=ex;form.DialogResult=DialogResult.Abort; }
        finally {form.Close();}
      };
      try { form.ShowDialog(); if(failure!=null)throw failure;if(result==null)throw new Exception("CANCELLED");return result; }
      finally {
        if(pAssertion!=IntPtr.Zero)WebAuthNFreeAssertion(pAssertion);
        if(pCredential!=IntPtr.Zero){Marshal.DestroyStructure(pCredential,typeof(Credential));Marshal.FreeHGlobal(pCredential);}
        if(pId!=IntPtr.Zero)Marshal.FreeHGlobal(pId);if(pClient!=IntPtr.Zero)Marshal.FreeHGlobal(pClient);
        Array.Clear(client,0,client.Length);
      }
    }
  }
  [STAThread] public static int Main(string[] args) {
    try {
      if(args.Length==1 && args[0]=="--probe") {Console.Out.Write(Json().Serialize(Probe()));return 0;}
      if(args.Length==1 && args[0]=="--ui-smoke") {Console.Out.Write(Json().Serialize(VisibilityProbe()));return 0;}
      if(args.Length!=0)throw new Exception("REQUEST");
      string input=Console.In.ReadToEnd();if(input.Length>16384)throw new Exception("REQUEST");
      var req=Json().Deserialize<Dictionary<string,object>>(input);Console.Out.Write(Json().Serialize(Get(req)));return 0;
    } catch(Exception ex) { string code=ex.Message; if(code!="CANCELLED" && code!="USER_HANDLE_UNAVAILABLE" && !code.StartsWith("NATIVE_REJECTED_"))code="NATIVE_UNAVAILABLE";Console.Error.Write(code);return 2; }
  }
}
