import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_CONVERSATIONS, mergeLibraries, newConversationId, MAX_STORED_CHARS, UNTITLED, activeConversation, deleteConversation, emptyState, selectConversation, setMessages, startConversation, titleFrom } from "../src/conversations.js";

const user = (content) => ({ role: "user", content });
const assistant = (content) => ({ role: "assistant", content });

test("the title is the first question", () => {
  assert.equal(titleFrom([user("When do we fly to Lisbon?"), assistant("Friday."), user("And back?")]), "When do we fly to Lisbon?");
});

test("whitespace in the question is collapsed, so a pasted block reads as one line", () => {
  assert.equal(titleFrom([user("  When   do we\n\nfly\tback? ")]), "When do we fly back?");
});

test("a long question is cut at a word with three dots, within 40 characters", () => {
  const title = titleFrom([user("How long do I bake the sourdough loaf in the Dutch oven at high heat")]);
  assert.equal(title, "How long do I bake the sourdough loaf...");
  assert.ok(title.length <= 40);
  assert.equal(titleFrom([user("x".repeat(100))]), `${"x".repeat(37)}...`);
});

test("a question of exactly 40 characters is kept whole", () => {
  const text = "a".repeat(39) + "b";
  assert.equal(titleFrom([user(text)]), text);
});

test("a conversation with no question has the untitled name", () => {
  assert.equal(titleFrom([]), UNTITLED);
  assert.equal(titleFrom([assistant("hello")]), UNTITLED);
  assert.equal(titleFrom([user("   ")]), UNTITLED);
});

test("a surrogate pair is not cut in half", () => {
  const title = titleFrom([user(`${"x".repeat(30)}${"\u{1F600}".repeat(20)}`)]);
  assert.equal(title, `${"x".repeat(30)}${"\u{1F600}".repeat(7)}...`);
});

const ids = (state) => state.items.map((c) => c.id);

test("starts with one empty conversation that is the active one", () => {
  const state = emptyState("a", 100);
  assert.deepEqual(state, { activeId: "a", items: [{ id: "a", title: UNTITLED, messages: [], updatedAt: 100 }] });
  assert.equal(activeConversation(state).id, "a");
});

test("saving messages titles the active conversation, stamps it and puts it first", () => {
  let state = emptyState("a", 1);
  state = setMessages(state, [user("first question")], 2);
  state = startConversation(state, "b", 3);
  state = setMessages(state, [user("second question")], 4);
  state = selectConversation(state, "a");
  state = setMessages(state, [user("first question"), assistant("yes")], 5);
  assert.deepEqual(ids(state), ["a", "b"]);
  assert.deepEqual(state.items[0], { id: "a", title: "first question", messages: [user("first question"), assistant("yes")], updatedAt: 5 });
  assert.equal(state.activeId, "a");
});

test("a new conversation goes first and becomes active, unless the active one is still empty", () => {
  let state = emptyState("a", 1);
  assert.equal(startConversation(state, "b", 2), state);
  state = setMessages(state, [user("q")], 3);
  state = startConversation(state, "b", 4);
  assert.deepEqual([ids(state), state.activeId], [["b", "a"], "b"]);
  assert.deepEqual(activeConversation(state).messages, []);
});

test("selecting switches the active conversation, and an unknown id changes nothing", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  state = setMessages(state, [user("r")], 4);
  const picked = selectConversation(state, "a");
  assert.equal(picked.activeId, "a");
  assert.deepEqual(ids(picked), ["b", "a"]);
  assert.equal(selectConversation(state, "nope"), state);
});

test("deleting a conversation that is not active keeps the active one", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  const after = deleteConversation(state, "a", "x", 4);
  assert.deepEqual([ids(after), after.activeId], [["b"], "b"]);
  let three = setMessages(emptyState("a", 1), [user("q")], 2);
  three = setMessages(startConversation(three, "b", 3), [user("r")], 4);
  three = selectConversation(setMessages(startConversation(three, "c", 5), [user("s")], 6), "a");
  const kept = deleteConversation(three, "b", "x", 6);
  assert.deepEqual([ids(kept), kept.activeId], [["c", "a"], "a"]);
});

test("deleting the active conversation activates the newest of the rest, or starts an empty one", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  state = setMessages(state, [user("r")], 4);
  state = startConversation(state, "c", 5);
  const afterC = deleteConversation(state, "c", "x", 6);
  assert.deepEqual([ids(afterC), afterC.activeId], [["b", "a"], "b"]);
  const last = deleteConversation(emptyState("a", 1), "a", "x", 7);
  assert.deepEqual(last, { ...emptyState("x", 7), deleted: [{ id: "a", at: 7 }] });
  assert.equal(deleteConversation(state, "nope", "x", 8), state);
});

// Another tab that still has a deleted conversation must not save it back.
test("deleting remembers the id and the time, newest first, and the other reducers keep that list", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = setMessages(startConversation(state, "b", 3), [user("r")], 4);
  state = setMessages(startConversation(state, "c", 5), [user("s")], 6);
  state = deleteConversation(deleteConversation(state, "a", "x", 7), "b", "x", 8);
  assert.deepEqual(state.deleted, [{ id: "b", at: 8 }, { id: "a", at: 7 }]);
  state = selectConversation(setMessages(startConversation(state, "d", 9), [user("t")], 10), "c");
  assert.deepEqual(state.deleted, [{ id: "b", at: 8 }, { id: "a", at: 7 }]);
});

test("at most 100 deletions are remembered", () => {
  let state = setMessages(emptyState("c0", 0), [user("q")], 0);
  for (let i = 1; i <= 105; i += 1) state = deleteConversation(setMessages(startConversation(state, `c${i}`, i), [user("q")], i), `c${i - 1}`, "x", i);
  assert.equal(state.deleted.length, 100);
  assert.deepEqual(state.deleted[0], { id: "c104", at: 105 });
});

test("the reducers never change the state they are given", () => {
  const state = Object.freeze({ activeId: "a", items: Object.freeze([Object.freeze({ id: "a", title: UNTITLED, messages: Object.freeze([]), updatedAt: 1 })]) });
  setMessages(state, [user("q")], 2);
  startConversation(state, "b", 2);
  deleteConversation(state, "a", "x", 2);
  selectConversation(state, "a");
});

function withConversations(n, content = "q") {
  let state = emptyState("c0", 0);
  for (let i = 0; i < n; i += 1) {
    state = setMessages(state, [user(`${content} ${i}`)], i + 1);
    if (i < n - 1) state = startConversation(state, `c${i + 1}`, i + 1);
  }
  return state;
}

test("keeps at most twenty conversations by dropping the oldest", () => {
  assert.equal(MAX_CONVERSATIONS, 20);
  const full = withConversations(20);
  assert.equal(full.items.length, 20);
  assert.equal(startConversation(full, "new", 100).items.length, 20);
  const over = setMessages(startConversation(full, "new", 100), [user("fresh")], 101);
  assert.equal(over.items.length, 20);
  assert.equal(over.items[0].id, "new");
  assert.ok(!ids(over).includes("c0"));
  assert.ok(ids(over).includes("c1"));
});

test("drops the oldest conversations when the stored text passes the size cap, never the active one", () => {
  const big = "x".repeat(MAX_STORED_CHARS / 4);
  let state = emptyState("a", 1);
  for (const [i, id] of ["a", "b", "c", "d"].entries()) {
    if (i > 0) state = startConversation(state, id, i + 1);
    state = setMessages(state, [user(big.slice(0, -1) + i)], i + 2);
  }
  assert.equal(state.items.length, 4);
  state = setMessages(startConversation(state, "e", 10), [user("tiny")], 11);
  assert.deepEqual(ids(state), ["e", "d", "c", "b"]);
  const old = selectConversation(state, "b");
  const after = setMessages(startConversation(old, "f", 12), [user(big)], 13);
  assert.ok(ids(after).includes("f"));
  assert.ok(!ids(after).includes("b"));
});

test("an old conversation is dropped even when the active one is older still", () => {
  let state = withConversations(20);
  state = selectConversation(state, "c0");
  const after = setMessages(startConversation(setMessages(state, [user("q 0")], 50), "n", 51), [user("n")], 52);
  assert.equal(after.items.length, 20);
  assert.ok(ids(after).includes("n"));
});

test("an empty conversation that is not active is dropped", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  state = selectConversation(state, "a");
  state = setMessages(state, [user("q"), assistant("a")], 4);
  assert.deepEqual(ids(state), ["a"]);
});

test("leaving a blank conversation by selecting another drops the blank one", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = startConversation(state, "b", 3);
  assert.deepEqual(ids(selectConversation(state, "a")), ["a"]);
});

test("new ids are distinct and short enough to be saved", () => {
  const made = new Set(Array.from({ length: 50 }, newConversationId));
  assert.equal(made.size, 50);
  for (const id of made) assert.ok(typeof id === "string" && id.length > 0 && id.length <= 64, id);
});

function withCrypto(value, fn) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  Object.defineProperty(globalThis, "crypto", { configurable: true, writable: true, value });
  try {
    fn();
  } finally {
    if (original) Object.defineProperty(globalThis, "crypto", original);
    else delete globalThis.crypto;
  }
}

test("the id comes from crypto.randomUUID where there is one, and is still made where there is not", () => {
  withCrypto({ randomUUID: () => "uuid-1" }, () => assert.equal(newConversationId(), "uuid-1"));
  withCrypto({}, () => assert.notEqual(newConversationId(), newConversationId()));
  withCrypto(undefined, () => assert.notEqual(newConversationId(), newConversationId()));
});

const conv = (id, text, updatedAt, n = 1) => ({ id, title: text, messages: Array.from({ length: n }, (_, i) => (i % 2 ? assistant(text) : user(text))), updatedAt });
const merge = (mine, theirs, keepActive = false) => mergeLibraries(mine, theirs, { newId: () => "blank", now: 50, keepActive });

test("each conversation comes from the tab that changed it last, newest first", () => {
  const mine = { activeId: "a", items: [conv("b", "mine b", 4), conv("a", "mine a", 2)], deleted: [] };
  const theirs = { activeId: "c", items: [conv("a", "their a", 5), conv("c", "their c", 3)], deleted: [] };
  const merged = merge(mine, theirs);
  assert.deepEqual(merged.items.map((c) => [c.id, c.title]), [["a", "their a"], ["b", "mine b"], ["c", "their c"]]);
  assert.equal(merged.activeId, "a");
});

// Tabs A and B both had X. A added two turns to X and started Z. B, still
// with its old copy of X, must take A's X and not write the old one back.
test("a stale copy of the open conversation gives way to the newer one", () => {
  const b = { activeId: "x", items: [conv("x", "x", 1, 2)], deleted: [] };
  const stored = { activeId: "z", items: [conv("z", "z", 3), conv("x", "x", 2, 4)], deleted: [] };
  const merged = merge(b, stored);
  assert.equal(activeConversation(merged).messages.length, 4);
  assert.deepEqual(ids(merged), ["z", "x"]);
});

test("a deletion in either tab removes a conversation not changed since, and the deletions are kept", () => {
  const mine = { activeId: "a", items: [conv("a", "a", 9), conv("b", "b", 4), conv("c", "c", 6), conv("e", "e", 5)], deleted: [{ id: "d", at: 2 }] };
  const theirs = { activeId: "a", items: [conv("a", "a", 9)], deleted: [{ id: "b", at: 5 }, { id: "c", at: 5 }, { id: "e", at: 5 }, { id: "d", at: 1 }] };
  const merged = merge(mine, theirs);
  assert.deepEqual(ids(merged), ["a", "c"], "c changed here after it was deleted there");
  assert.deepEqual(merged.deleted, [{ id: "b", at: 5 }, { id: "c", at: 5 }, { id: "e", at: 5 }, { id: "d", at: 2 }]);
});

test("an open conversation deleted in another tab makes way for a blank one, unless it must be kept", () => {
  const mine = { activeId: "a", items: [conv("a", "a", 3), conv("b", "b", 2)], deleted: [] };
  const theirs = { activeId: "b", items: [conv("b", "b", 2), conv("a", "newer a", 4)], deleted: [{ id: "a", at: 5 }] };
  const merged = merge(mine, theirs);
  assert.deepEqual([merged.activeId, activeConversation(merged).messages], ["blank", []]);
  assert.deepEqual(ids(merged), ["blank", "b"]);
  const kept = merge(mine, theirs, true);
  assert.equal(kept.activeId, "a");
  assert.equal(activeConversation(kept), mine.items[0], "while a reply arrives the open one is left as it is");
  assert.equal(activeConversation(merge(mine, { ...theirs, deleted: [] }, true)), mine.items[0]);
});

test("a blank conversation from the other tab is not taken, a tie keeps mine, and nothing changed gives the same state back", () => {
  const mine = { activeId: "a", items: [conv("a", "mine", 2)], deleted: [] };
  const theirs = { activeId: "z", items: [{ id: "z", title: "New conversation", messages: [], updatedAt: 3 }, conv("a", "theirs", 2)], deleted: [] };
  assert.equal(merge(mine, theirs), mine);
  assert.equal(merge(mine, mine), mine);
  const older = { activeId: "a", items: [conv("a", "mine", 2)] };
  assert.equal(merge(older, { activeId: "a", items: [] }).items[0], older.items[0]);
});

test("a conversation deleted again after it came back is remembered once, at the later time", () => {
  let state = setMessages(emptyState("a", 1), [user("q")], 2);
  state = setMessages(startConversation(state, "b", 3), [user("r")], 4);
  state = deleteConversation(state, "a", "x", 5);
  state = { ...state, items: [...state.items, { id: "a", title: "q", messages: [user("q again")], updatedAt: 6 }] };
  state = deleteConversation(state, "a", "x", 7);
  assert.deepEqual(state.deleted, [{ id: "a", at: 7 }]);
});
