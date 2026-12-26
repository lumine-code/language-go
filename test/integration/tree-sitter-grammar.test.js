const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const { Point } = require("lumine");
const fs = require("fs");
const path = require("path");

const packagePath = (name) => {
  const sibling = path.resolve(__dirname, "../../..", name);
  return fs.existsSync(sibling) ? sibling : name;
};

const highlightsPath = path.join(__dirname, "../..", "grammars", "go-highlights.scm");

describe("WASM Tree-sitter Go grammar", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-go");
  });

  it("passes grammar tests", async () => {
    await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.go"), /\/\//);
  });

  async function openFixture(name) {
    const editor = await lumine.workspace.open(path.join(__dirname, "../../spec/fixtures", name));
    await editor.languageMode.ready;
    return editor;
  }

  function scopesAt(editor, needle, offset = 0) {
    const index = editor.getText().indexOf(needle);
    assert.notEqual(index, -1);
    const position = editor.getBuffer().positionForCharacterIndex(index + offset);
    return editor.scopeDescriptorForBufferPosition(position).getScopesArray();
  }

  async function highlightCaptures(editor, options) {
    const query = await editor.getGrammar().getQuery("highlightsQuery");
    const root = editor.getBuffer().getLanguageMode().rootLanguageLayer.tree.rootNode;
    return query.captures(root, options);
  }

  it("selects and highlights go.mod files", async () => {
    const editor = await openFixture("sample.go.mod");

    assert.equal(editor.getGrammar().scopeName, "source.mod");
    assert.ok(scopesAt(editor, "module").includes("keyword.control.go-mod"));
    assert.ok(
      scopesAt(editor, "example.com/lumine/sample").includes("string.unquoted.path.go-mod"),
    );
  });

  it("selects and highlights go.sum files", async () => {
    const editor = await openFixture("sample.go.sum");

    assert.equal(editor.getGrammar().scopeName, "source.sum");
    assert.ok(
      scopesAt(editor, "github.com/tree-sitter/go-tree-sitter").includes(
        "string.unquoted.path.gosum",
      ),
    );
    assert.ok(scopesAt(editor, "h1:", 3).includes("string.unquoted.checksum.gosum"));
  });

  it("selects and highlights Go text templates", async () => {
    const editor = await openFixture("sample.gotmpl");

    assert.equal(editor.getGrammar().scopeName, "source.gotemplate");
    assert.ok(scopesAt(editor, "define").includes("keyword.control.directive.gotemplate"));
    assert.ok(scopesAt(editor, "printf").includes("support.function.builtin.gotemplate"));
  });

  it("selects the Go HTML template wrapper", async () => {
    await lumine.packages.activatePackage("language-html");
    const editor = await openFixture("sample.gohtml");

    assert.equal(editor.getGrammar().scopeName, "text.html.gohtml");
    assert.ok(scopesAt(editor, "if").includes("keyword.control.conditional.gotemplate"));
    assert.equal(
      scopesAt(editor, "<h1>", 1).some((scope) => scope.startsWith("entity.name.tag")),
      true,
    );
  });

  it("keeps nested template text in one HTML document across attribute fragments", async () => {
    await lumine.packages.activatePackage(packagePath("language-html"));
    const editor = await lumine.workspace.open();
    try {
      editor.setGrammar(lumine.grammars.grammarForScopeName("text.html.gohtml"));
      editor.setText('<div {{if .X}}class="{{.Class}}"{{end}}>Hi</div>');
      await editor.languageMode.ready;
      await editor.languageMode.atGrammarSettlement();
      const layers = editor.languageMode
        .getAllInjectionLayers()
        .filter((layer) => layer.grammar.scopeName === "text.html.basic");
      assert.equal(layers.length, 1);
      assert.equal(layers[0].tree.rootNode.hasError, false);
      assert.equal(layers[0].tree.rootNode.descendantsOfType("attribute").length, 1);
    } finally {
      editor.destroy();
    }
  });

  it("routes file-oriented injection aliases to their exact grammars", () => {
    for (const [alias, scopeName] of [
      ["go.mod", "source.mod"],
      ["go.sum", "source.sum"],
      ["go.work.sum", "source.sum"],
      ["gohtml", "text.html.gohtml"],
      ["gohtmltmpl", "text.html.gohtml"],
    ]) {
      assert.equal(lumine.grammars.treeSitterGrammarForLanguageString(alias)?.scopeName, scopeName);
    }
  });

  it("keeps parameter and composite-literal delimiters leaf-rooted", async () => {
    const querySource = fs.readFileSync(highlightsPath, "utf8");
    assert.doesNotMatch(querySource, /\((?:composite_literal|parameter_list)\s*\n\s*(?:body:|")/);
    assert.ok(querySource.includes('(#is? test.typeAt "parent parameter_list")'));

    const editor = await lumine.workspace.open();
    const text = 'package p\nvar empty = ""\nfunc f(value int) { _ = []int{1, 2} }';
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.go"));
    editor.setText(text);
    await editor.languageMode.ready;

    const scopesAt = (index) =>
      editor
        .scopeDescriptorForBufferPosition(editor.getBuffer().positionForCharacterIndex(index))
        .getScopesArray();

    assert.ok(
      scopesAt(text.indexOf("f(") + 1).includes(
        "punctuation.definition.parameters.begin.bracket.round.go",
      ),
    );
    assert.ok(
      scopesAt(text.indexOf(") {")).includes(
        "punctuation.definition.parameters.end.bracket.round.go",
      ),
    );
    assert.ok(
      scopesAt(text.indexOf("int{") + 3).includes(
        "punctuation.definition.struct.begin.bracket.curly.go",
      ),
    );
    assert.ok(
      scopesAt(text.indexOf("2}") + 1).includes(
        "punctuation.definition.struct.end.bracket.curly.go",
      ),
    );
    const emptyString = text.indexOf('""');
    assert.ok(scopesAt(emptyString).includes("punctuation.definition.string.begin.go"));
    assert.ok(!scopesAt(emptyString).includes("punctuation.definition.string.end.go"));
    assert.ok(scopesAt(emptyString + 1).includes("punctuation.definition.string.end.go"));
    assert.ok(!scopesAt(emptyString + 1).includes("punctuation.definition.string.begin.go"));
  });

  it("keeps leaf-rooted captures viewport-local and bounded", async () => {
    const editor = await lumine.workspace.open("capture-budget.go");
    editor.setText(
      "package p\r\n" +
        Array.from(
          { length: 1000 },
          (_, index) => `var x${index} = T{A: "value"} // generated`,
        ).join("\r\n"),
    );
    await editor.languageMode.ready;
    const captures = await highlightCaptures(editor);
    const tileCaptures = await highlightCaptures(editor, {
      startPosition: new Point(400, 0),
      endPosition: new Point(406, 0),
    });

    assert.ok(captures.length <= 19000);
    assert.ok(tileCaptures.length <= 115);

    const multiline = ["package p", "var x = T{", ...Array(6000).fill("  A: 1,"), "}"].join("\r\n");
    editor.setText(multiline);
    await editor.languageMode.atTransactionEnd();
    const closingRow = editor.getLastBufferRow();
    const closingCaptures = await highlightCaptures(editor, {
      startPosition: new Point(closingRow, 0),
      endPosition: new Point(closingRow, 1),
    });
    assert.equal(
      closingCaptures.some(
        ({ name, node }) =>
          name === "punctuation.definition.struct.end.bracket.curly.go" &&
          node.startPosition.row === closingRow,
      ),
      true,
    );

    const options = {
      startPosition: new Point(3000, 0),
      endPosition: new Point(3006, 0),
    };
    assert.ok((await highlightCaptures(editor, options)).length <= 100);
  });
});
