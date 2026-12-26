const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("go conservative indentation", () => {
  let editor;
  beforeEach(async () => {
    editor = null;

    await lumine.packages.activatePackage("language-go");
  });
  afterEach(() => editor?.destroy());
  async function start(file, text) {
    if (!editor || !editor.getPath()?.endsWith(file)) {
      editor?.destroy();
      editor = await lumine.workspace.open(file);
    }
    editor.update({ autoIndent: true, tabLength: 2, softTabs: true });
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
  }
  describe("go", () => {
    it("indents Enter inside a block", async () => {
      await start("indentation.go", "func main() {\n}");
      editor.setCursorBufferPosition([0, Infinity]);
      await editor.insertNewline();
      assert.equal(editor.lineTextForBufferRow(1), "  ");
    });
    it("dedents a typed closing brace", async () => {
      await start("indentation.go", "func main() {\n  run()\n  ");
      editor.setCursorBufferPosition([2, Infinity]);
      await editor.insertText("}", { autoIndent: true, autoDecreaseIndent: true });
      await editor.whenGrammarSettled();
      assert.equal(editor.lineTextForBufferRow(2), "}");
    });
    it("reindents a body and its closing delimiter once", async () => {
      await start("indentation.go", "func main() {\nrun()\n}");
      await editor.autoIndentBufferRows(0, 2);
      assert.equal(editor.getText(), "func main() {\n  run()\n}");
    });
    it("does not add indent after a complete one-line block or delimiters in a comment", async () => {
      for (const text of ["func main() { run() }", "// { [ ("]) {
        await start("indentation.go", text);
        editor.moveToEndOfLine();
        await editor.insertNewline();
        assert.equal(editor.lineTextForBufferRow(1), "");
      }
    });
    it("preserves multiline literal whitespace during reindent", async () => {
      const source = "package main\nvar value = `first\n      { [ (\n  last`";
      await start("indentation.go", source);
      await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
      assert.equal(editor.getText(), source);
    });
    it("preserves multiline comment interiors during reindent", async () => {
      const source = "/* first\n      { [ (\n  last */";
      await start("indentation.go", source);
      await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
      assert.equal(editor.getText(), source);
    });
  });
  it("aligns switch and select cases with their owning statement", async () => {
    for (const text of [
      "switch value {\ncase 1:\n  run()\ncase 2:\n  stop()\n}",
      "select {\ncase <-ready:\n  run()\ndefault:\n  stop()\n}",
    ]) {
      await start(
        "test.go",
        "package main\nfunc main() {\n  " + text.replace(/\n/g, "\n  ") + "\n}",
      );
      assert.equal(await editor.suggestedIndentForBufferRow(3), 1);
      assert.equal(await editor.suggestedIndentForBufferRow(4), 2);
      assert.equal(await editor.suggestedIndentForBufferRow(5), 1);
      assert.equal(await editor.suggestedIndentForBufferRow(7), 1);
    }
  });
  it("indents grouped module requirements and aligns the closing parenthesis", async () => {
    await start("go.mod", "module example.org/demo\nrequire (\nexample.org/module v1.0.0\n)");
    await editor.autoIndentBufferRows(0, 3);
    assert.equal(editor.lineTextForBufferRow(2), "  example.org/module v1.0.0");
    assert.equal(editor.lineTextForBufferRow(3), ")");
  });
  it("balances template branches and complete inline template actions", async () => {
    await start("test.gotmpl", "{{ if .Ready }}\n  ready\n{{ else }}\n  waiting\n{{ end }}");
    assert.equal(await editor.suggestedIndentForBufferRow(1), 1);
    assert.equal(await editor.suggestedIndentForBufferRow(2), 0);
    assert.equal(await editor.suggestedIndentForBufferRow(3), 1);
    assert.equal(await editor.suggestedIndentForBufferRow(4), 0);
    editor.setText("{{ if .Ready }}ready{{ end }}");
    await editor.whenGrammarSettled();
    editor.setCursorBufferPosition([0, Infinity]);
    await editor.insertNewline();
    assert.equal(editor.lineTextForBufferRow(1), "");
  });

  it("preserves multiline raw values and comments in templates", async () => {
    for (const source of [
      "{{ $value := `first\n      if { (\n  last` }}",
      "{{/* first\n      if { (\n  last */}}",
    ]) {
      await start("literal.gotmpl", source);
      await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
      assert.equal(editor.getText(), source);
    }
  });

  it("aligns a standalone template branch only when its complete tag is typed", async () => {
    for (const tag of ["{{ end }}", "{{ else }}", "{{- end -}}", "{{- else -}}"]) {
      await start("typed.gotmpl", "{{ if .Ready }}\n  body\n  ");
      editor.setCursorBufferPosition([2, Infinity]);
      for (const character of tag) {
        await editor.insertText(character, { autoIndent: true, autoDecreaseIndent: true });
        await editor.whenGrammarSettled();
        if (editor.lineTextForBufferRow(2).trim() !== tag) {
          assert.equal(editor.lineTextForBufferRow(2).startsWith("  "), true);
        }
      }
      assert.equal(editor.lineTextForBufferRow(2), tag);
    }
  });

  it("matches the nested template owner and preserves inline output when typing", async () => {
    for (const [source, tag, expected] of [
      ["{{ if .Outer }}\n  {{ range .Items }}\n    body\n    ", "{{ end }}", "  {{ end }}"],
      ["{{ if .Ready }}\n  body\n  output ", "{{ end }}", "  output {{ end }}"],
      ["{{ if .Ready }}\n  body\n  output ", "{{ else }}", "  output {{ else }}"],
    ]) {
      await start("inline.gotmpl", source);
      const row = editor.getLastBufferRow();
      editor.setCursorBufferPosition([row, Infinity]);
      for (const character of tag) {
        await editor.insertText(character, { autoIndent: true, autoDecreaseIndent: true });
        await editor.whenGrammarSettled();
      }
      assert.equal(editor.lineTextForBufferRow(row), expected);
    }
  });

  it("keeps a manual correction when text is typed after a completed template tag", async () => {
    await start("manual.gotmpl", "{{ if .Ready }}\n  body\n    {{ end }}");
    editor.setCursorBufferPosition([2, Infinity]);
    for (const character of " output") {
      await editor.insertText(character, { autoIndent: true, autoDecreaseIndent: true });
      await editor.whenGrammarSettled();
    }
    assert.equal(editor.lineTextForBufferRow(2), "    {{ end }} output");
  });

  it("bounds the preceding template text inspected when a standalone end tag is typed", async () => {
    await start("long.gotmpl", "{{ if .Ready }}\n" + "  body\n".repeat(12000) + "  ");
    const row = editor.getLastBufferRow();
    editor.setCursorBufferPosition([row, Infinity]);
    for (const character of "{{ end }}") {
      await editor.insertText(character, { autoIndent: true, autoDecreaseIndent: true });
      await editor.whenGrammarSettled();
    }
    assert.equal(editor.lineTextForBufferRow(row), "{{ end }}");
  });
});
