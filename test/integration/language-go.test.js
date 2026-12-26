const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("Go Tree-sitter indentation", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-go");
  });

  it("indents a block body and dedents its closing brace", async () => {
    const editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.go"));
    editor.setText("package main\nfunc main() {\nvalue := 1\n}\n");
    await editor.languageMode.ready;

    assert.equal(editor.suggestedIndentForBufferRow(2), 1);
    assert.equal(editor.suggestedIndentForBufferRow(3), 0);
  });
});
