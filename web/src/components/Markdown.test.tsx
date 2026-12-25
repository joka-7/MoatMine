import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import Markdown from "./Markdown";

afterEach(cleanup);

const html = (text: string) => render(<Markdown text={text} />).container.querySelector(".md")?.innerHTML;

describe("Markdown", () => {
  it.each([
    ["**bold** and *soft*", "<p><strong>bold</strong> and <em>soft</em></p>"],
    ["## Risk\ntext", '<p class="md-h">Risk</p><p>text</p>'],
    ["- one\n- two", "<ul><li>one</li><li>two</li></ul>"],
    ["3. three\n4. four", '<ol start="3"><li>three</li><li>four</li></ol>'],
    ["line\nnext", "<p>line<br>next</p>"],
    ["2 * 3 * 4", "<p>2 * 3 * 4</p>"],
    ["```\na < b\n```", '<pre dir="ltr">a &lt; b</pre>'],
  ])("renders %j", (text, expected) => {
    expect(html(text)).toBe(expected);
  });

  it("renders a table without its rule line", () => {
    const { container } = render(<Markdown text={"| Stock | P/E |\n|---|---:|\n| AAPL | 30 |"} />);
    expect([...container.querySelectorAll("th,td")].map((c) => c.textContent)).toEqual(["Stock", "P/E", "AAPL", "30"]);
  });

  it("never turns an answer into live HTML or a script link", () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> [click](javascript:alert(1)) [ok](https://example.com)'} />);
    expect(container.querySelector("img")).toBeNull();
    expect([...container.querySelectorAll("a")].map((l) => l.getAttribute("href"))).toEqual(["https://example.com/"]);
  });
});
