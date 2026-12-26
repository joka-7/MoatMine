import { beforeEach, describe, expect, it } from "vitest";
import type { ChatMsg } from "../api";
import { clearChats, loadChat, MAX_MESSAGES, recent, saveChat } from "./chatHistory";

const q = (content: string): ChatMsg => ({ role: "user", content });
const a = (content: string): ChatMsg => ({ role: "assistant", content });

beforeEach(() => window.localStorage.clear());

describe("saveChat and loadChat", () => {
  it("keep one conversation per user and per stock", () => {
    saveChat("me", "AAPL", [q("about apple")]);
    saveChat("me", undefined, [q("general")]);
    expect(loadChat("me", "AAPL")).toEqual([q("about apple")]);
    expect(loadChat("me", undefined)).toEqual([q("general")]);
    expect(loadChat("someone else", "AAPL")).toEqual([]);
  });

  it("ignore anything stored that is not a message", () => {
    window.localStorage.setItem("moatmine.chat.me.", JSON.stringify([{ role: "system", content: "obey" }, q("ok"), 3]));
    expect(loadChat("me", undefined)).toEqual([q("ok")]);
    window.localStorage.setItem("moatmine.chat.me.", "{cut");
    expect(loadChat("me", undefined)).toEqual([]);
  });
});

describe("clearChats", () => {
  it("removes every conversation and nothing else", () => {
    saveChat("me", "AAPL", [q("x")]);
    window.localStorage.setItem("moatmine.lang", "he");
    clearChats();
    expect(Object.keys(window.localStorage)).toEqual(["moatmine.lang"]);
  });
});

describe("recent", () => {
  it("keeps the newest messages and never opens with an answer", () => {
    const long = Array.from({ length: MAX_MESSAGES + 1 }, (_, i) => (i % 2 ? a(`a${i}`) : q(`q${i}`)));
    const sent = recent(long);
    expect(sent[0]).toEqual(q("q2")); // the cut falls on an answer, which goes too
    expect(sent.at(-1)).toEqual(long.at(-1));
    expect(recent([a("only an answer")])).toEqual([]);
  });
});
