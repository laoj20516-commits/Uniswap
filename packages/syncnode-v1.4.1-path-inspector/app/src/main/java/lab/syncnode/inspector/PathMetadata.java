package lab.syncnode.inspector;
/** Offline syntax inspection only. Does not derive, resolve, or export keys. */
public final class PathMetadata {
    public static boolean valid(String s) {
        if (s == null || s.length() > 128) return false;
        String[] t = s.split("/", -1);
        if (t.length != 6 || !t[0].equals("m") || !t[1].equals("44'")) return false;
        for (int i=2; i<6; i++) {
            String v = t[i];
            if (i<=3) { if (!v.endsWith("'")) return false; v=v.substring(0,v.length()-1); }
            if (!v.matches("0|[1-9][0-9]{0,9}")) return false;
            if (Long.parseLong(v)>2147483647L) return false;
            if (i==4 && !v.equals("0") && !v.equals("1")) return false;
        }
        return true;
    }
    public static void main(String[] args) {
        for (String s : args) System.out.println(valid(s) ? "VALID_SYNTAX" : "REJECTED");
    }
}
