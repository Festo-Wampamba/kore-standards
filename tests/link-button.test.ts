import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { LinkButton } from "../src/app/auth/trial/security/LinkButton"

test("link and disconnect render native submit actions without initializing a Clerk modal", () => {
  for (const linked of [false, true]) {
    const html = renderToStaticMarkup(createElement(LinkButton, { linked }))
    const button = html.match(/<button [^>]*>/)?.[0] ?? ""
    assert.match(button, / type="submit"/)
    assert.match(button, / name="action"/)
    assert.ok(button.includes(` value="${linked ? "unlink" : "link"}"`))
    assert.doesNotMatch(button, / disabled[ =>]/)
  }
})
