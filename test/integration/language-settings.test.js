const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("go editing settings", () => {
  let editor;
  beforeEach(async () => {
    editor = null;
    await lumine.packages.activatePackage("language-source");
    await lumine.packages.activatePackage("language-go");
  });
  afterEach(() => editor?.destroy());
  async function start(scope, text = "value") {
    editor ??= await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName(scope));
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
    editor.update({ autoIndent: false });
  }
  it("selects workspace checksums without treating a workspace manifest as go.mod", () => {
    for (const file of ["go.sum", "go.work.sum"])
      assert.equal(
        lumine.grammars.selectGrammar(file, "example.org/module v1.0.0 h1:abcdef=\n").scopeName,
        "source.sum",
      );
    assert.notEqual(
      lumine.grammars.selectGrammar("go.work", "go 1.24\nuse ./module\n").scopeName,
      "source.mod",
    );
    assert.notEqual(
      lumine.grammars.selectGrammar("checksums.sum", "hash\n").scopeName,
      "source.sum",
    );
  });
  it("leaves checksum lines unchanged when comment toggling has no valid delimiter", async () => {
    const text = "example.org/module v1.0.0 h1:abcdef=\n";
    await start("source.sum", text);
    const comments = await editor.getCommentDelimitersForBufferPosition([0, 0]);
    assert.equal(comments?.line, undefined);
    assert.equal(comments?.block, undefined);
    await editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.getText(), text);
  });

  it("uses Go module line comments with the generic source fallback active", async () => {
    await start("source.mod", "module example.org/test");
    assert.deepEqual(await editor.getCommentDelimitersForBufferPosition([0, 0]), {
      line: "//",
      block: undefined,
    });
    await editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.getText(), "// module example.org/test");
    await editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.getText(), "module example.org/test");
  });

  it("uses template block comments with the generic source fallback active", async () => {
    await start("source.gotemplate", "value");
    assert.deepEqual(await editor.getCommentDelimitersForBufferPosition([0, 0]), {
      line: undefined,
      block: ["{{/*", "*/}}"],
    });
    await editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.getText(), "{{/* value */}}");
    await editor.toggleLineCommentsForBufferRows(0, 0);
    assert.equal(editor.getText(), "value");
  });

  it("honors explicit user comment policy in checksum files", async () => {
    const options = { scopeSelector: ".source.sum" };
    try {
      lumine.config.set("editor.commentStart", "# ", options);
      lumine.config.set("editor.commentDelimiters", { line: "#" }, options);
      await start("source.sum", "example.org/module v1.0.0 h1:abcdef=");
      assert.deepEqual(await editor.getCommentDelimitersForBufferPosition([0, 0]), {
        line: "#",
        block: undefined,
      });
      await editor.toggleLineCommentsForBufferRows(0, 0);
      assert.equal(editor.getText(), "# example.org/module v1.0.0 h1:abcdef=");
    } finally {
      lumine.config.unset("editor.commentStart", options);
      lumine.config.unset("editor.commentDelimiters", options);
    }
  });
});
