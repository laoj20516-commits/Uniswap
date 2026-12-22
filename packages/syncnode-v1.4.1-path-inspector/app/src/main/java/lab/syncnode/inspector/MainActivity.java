package lab.syncnode.inspector;
import android.app.Activity;
import android.os.Bundle;
import android.text.InputFilter;
import android.widget.*;

/** Standalone offline metadata checker. No wallet, key, network or file interfaces. */
public final class MainActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL); page.setPadding(24,32,24,24);
        TextView note = new TextView(this);
        note.setText("仅检查公开路径文本的语法。不定位账户，不派生或导出密钥。"); page.addView(note);
        EditText input = new EditText(this); input.setSingleLine(true);
        input.setSaveEnabled(false); input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(129)});
        input.setHint("m/44'/195'/0'/0/0"); page.addView(input);
        TextView result = new TextView(this); result.setSaveEnabled(false); page.addView(result);
        Button check = new Button(this); check.setText("检查语法"); page.addView(check);
        check.setOnClickListener(v -> result.setText(PathMetadata.valid(input.getText().toString()) ? "VALID_SYNTAX：仅语法有效" : "REJECTED：格式不符合实验规则"));
        Button clear = new Button(this); clear.setText("清除"); page.addView(clear);
        clear.setOnClickListener(v -> { input.setText(""); result.setText(""); });
        setContentView(page);
    }
}
